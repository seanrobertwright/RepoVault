//! Where each commit of a repo sits in its graph: a lane (column) and a row, both grid
//! numbers. It gives the same answer as the TypeScript engine in `src/lib/graph/layout`,
//! which the test graphs in `src/__tests__/fixtures/layout` hold both to.
//!
//! 1. Commits are put in topological order, newest first, so that a child reserves its
//!    parents' lanes before they are placed. Ties go to the newer commit, then the lower
//!    SHA.
//! 2. Histories that share no commit get lane ranges of their own.
//! 3. A first parent continues its child's lane. Each further parent of a merge takes the
//!    lowest free lane, and a lane is free again once its branch has ended.
//! 4. The oldest commit gets row 0. A stored position is kept as it is, and new commits
//!    get rows above the highest stored one.

use std::{
    cmp::Ordering,
    collections::{BinaryHeap, HashMap, HashSet},
};

use serde::Serialize;
use specta::Type;

/// Bumping it lays every repo out again, once: stored positions of an older version are
/// not kept.
pub const LAYOUT_VERSION: i32 = 1;

/// A commit, as the layout needs it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LayoutCommit {
    pub sha: String,
    /// Milliseconds since 1970.
    pub committer_date: i64,
    /// The first parent comes first.
    pub parent_shas: Vec<String>,
    pub unreachable: bool,
}

/// Where a commit was stored, which a new layout keeps.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FrozenPosition {
    pub lane_idx: i32,
    pub row: i32,
}

/// A commit's place in the graph. The UI calls it `GraphPosition`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
#[serde(rename = "GraphPosition")]
pub struct Position {
    pub sha: String,
    pub lane_idx: i32,
    pub row: i32,
    pub unreachable: bool,
}

/// The line from a commit to one of its parents. The UI calls it `GraphEdge`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
#[serde(rename = "GraphEdge")]
pub struct Edge {
    pub child_sha: String,
    pub parent_sha: String,
    pub parent_index: i32,
    pub from_lane: i32,
    pub to_lane: i32,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutResult {
    /// By row, then lane.
    pub positions: Vec<Position>,
    /// By child SHA, then parent index.
    pub edges: Vec<Edge>,
    /// The highest lane plus one.
    pub lane_count: i32,
}

/// The commits have a cycle, so they have no topological order. Git histories have none.
#[derive(Debug, PartialEq, Eq, thiserror::Error)]
#[error("the commits have a cycle: only {placed} of {total} could be ordered")]
pub struct LayoutCycle {
    pub placed: usize,
    pub total: usize,
}

/// Lays the commits out. `frozen` holds the stored positions to keep. A parent that isn't
/// one of the commits is the edge of the slice, and isn't an error.
pub fn layout(
    commits: &[LayoutCommit],
    frozen: &HashMap<String, FrozenPosition>,
) -> Result<LayoutResult, LayoutCycle> {
    if commits.is_empty() {
        return Ok(LayoutResult::default());
    }
    let index_of: HashMap<&str, usize> = commits
        .iter()
        .enumerate()
        .map(|(index, commit)| (commit.sha.as_str(), index))
        .collect();
    let parents: Vec<Vec<Option<usize>>> = commits
        .iter()
        .map(|commit| {
            commit
                .parent_shas
                .iter()
                .map(|sha| index_of.get(sha.as_str()).copied())
                .collect()
        })
        .collect();
    let order = topological_order(commits, &parents)?;
    let component = components(&parents);

    // The newest commit of each history decides the order of their lane ranges.
    let mut tips: Vec<usize> = Vec::new();
    let mut tip_of: HashMap<usize, usize> = HashMap::new();
    for (index, &root) in component.iter().enumerate() {
        match tip_of.get(&root) {
            Some(&tip) if newest_first(&commits[index], &commits[tip]) != Ordering::Less => {}
            Some(_) => {
                tip_of.insert(root, index);
            }
            None => {
                tip_of.insert(root, index);
                tips.push(root);
            }
        }
    }
    tips.sort_by(|a, b| newest_first(&commits[tip_of[a]], &commits[tip_of[b]]));
    let mut slices: HashMap<usize, Vec<usize>> = HashMap::new();
    for &index in &order {
        slices.entry(component[index]).or_default().push(index);
    }
    let histories: Vec<Vec<usize>> = tips
        .iter()
        .map(|tip| slices.remove(tip).unwrap_or_default())
        .collect();

    let stored = Stored::new(commits, frozen);
    let packed = pack_lanes(commits, &histories, &parents, &stored);

    // Rows, oldest first.
    let mut next_row = frozen
        .values()
        .map(|position| position.row)
        .max()
        .unwrap_or(-1)
        + 1;
    let mut row_of = vec![0; commits.len()];
    for &index in order.iter().rev() {
        row_of[index] = match stored.of[index] {
            Some(position) => position.row,
            None => {
                next_row += 1;
                next_row - 1
            }
        };
    }
    let lane_of: Vec<i32> = (0..commits.len())
        .map(|index| stored.of[index].map_or(packed.lanes[index], |position| position.lane_idx))
        .collect();

    let mut positions: Vec<Position> = commits
        .iter()
        .enumerate()
        .map(|(index, commit)| Position {
            sha: commit.sha.clone(),
            lane_idx: lane_of[index],
            row: row_of[index],
            unreachable: commit.unreachable,
        })
        .collect();
    positions.sort_by_key(|position| (position.row, position.lane_idx));

    let mut edges: Vec<Edge> = packed
        .edges
        .into_iter()
        .map(|edge| Edge {
            child_sha: commits[edge.child].sha.clone(),
            parent_sha: commits[edge.child].parent_shas[edge.parent_index].clone(),
            parent_index: i32::try_from(edge.parent_index).unwrap_or(i32::MAX),
            from_lane: lane_of[edge.child],
            to_lane: edge.parent.map_or(edge.to_lane, |parent| lane_of[parent]),
        })
        .collect();
    edges.sort_by(|a, b| {
        a.child_sha
            .cmp(&b.child_sha)
            .then(a.parent_index.cmp(&b.parent_index))
    });

    let lane_count = positions
        .iter()
        .map(|position| position.lane_idx)
        .max()
        .unwrap_or(-1)
        + 1;
    Ok(LayoutResult {
        positions,
        edges,
        lane_count,
    })
}

/// Newer first, then the lower SHA.
fn newest_first(a: &LayoutCommit, b: &LayoutCommit) -> Ordering {
    b.committer_date
        .cmp(&a.committer_date)
        .then_with(|| a.sha.cmp(&b.sha))
}

/// A commit whose children have all been placed, in a heap that gives the next one.
struct Ready<'a>(&'a LayoutCommit, usize);

impl PartialEq for Ready<'_> {
    fn eq(&self, other: &Self) -> bool {
        self.cmp(other) == Ordering::Equal
    }
}

impl Eq for Ready<'_> {}

impl PartialOrd for Ready<'_> {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for Ready<'_> {
    /// The heap gives its greatest first, which is the first in [`newest_first`] order.
    fn cmp(&self, other: &Self) -> Ordering {
        newest_first(other.0, self.0)
    }
}

/// Every commit once, each before its parents. Walks with a loop, so a long history
/// can't overflow the stack.
fn topological_order(
    commits: &[LayoutCommit],
    parents: &[Vec<Option<usize>>],
) -> Result<Vec<usize>, LayoutCycle> {
    let mut children_left = vec![0_usize; commits.len()];
    for parent in parents.iter().flatten().flatten() {
        children_left[*parent] += 1;
    }
    let mut ready: BinaryHeap<Ready> = (0..commits.len())
        .filter(|&index| children_left[index] == 0)
        .map(|index| Ready(&commits[index], index))
        .collect();
    let mut order = Vec::with_capacity(commits.len());
    while let Some(Ready(_, index)) = ready.pop() {
        order.push(index);
        for &parent in parents[index].iter().flatten() {
            children_left[parent] -= 1;
            if children_left[parent] == 0 {
                ready.push(Ready(&commits[parent], parent));
            }
        }
    }
    if order.len() == commits.len() {
        Ok(order)
    } else {
        Err(LayoutCycle {
            placed: order.len(),
            total: commits.len(),
        })
    }
}

/// For each commit, the lowest index of the commits it shares a history with.
fn components(parents: &[Vec<Option<usize>>]) -> Vec<usize> {
    let mut root: Vec<usize> = (0..parents.len()).collect();
    fn find(root: &mut [usize], index: usize) -> usize {
        let mut top = index;
        while root[top] != top {
            top = root[top];
        }
        let mut current = index;
        while root[current] != top {
            let next = root[current];
            root[current] = top;
            current = next;
        }
        top
    }
    for (child, parents) in parents.iter().enumerate() {
        for &parent in parents.iter().flatten() {
            let a = find(&mut root, child);
            let b = find(&mut root, parent);
            if a != b {
                root[a.max(b)] = a.min(b);
            }
        }
    }
    (0..parents.len())
        .map(|index| find(&mut root, index))
        .collect()
}

/// What a lane holds while the packer walks down the graph.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Lane {
    Free,
    /// Kept for a stored commit.
    Stored,
    /// Kept for this commit, a parent of one already placed.
    For(usize),
}

struct RawEdge {
    child: usize,
    parent_index: usize,
    parent: Option<usize>,
    to_lane: i32,
}

/// The stored positions, by SHA and by commit index.
struct Stored<'a> {
    by_sha: &'a HashMap<String, FrozenPosition>,
    of: Vec<Option<FrozenPosition>>,
    lanes: HashSet<i32>,
}

impl<'a> Stored<'a> {
    fn new(commits: &[LayoutCommit], by_sha: &'a HashMap<String, FrozenPosition>) -> Self {
        Self {
            by_sha,
            of: commits
                .iter()
                .map(|commit| by_sha.get(&commit.sha).copied())
                .collect(),
            lanes: by_sha.values().map(|position| position.lane_idx).collect(),
        }
    }

    fn is_empty(&self) -> bool {
        self.by_sha.is_empty()
    }
}

struct Packed {
    lanes: Vec<i32>,
    edges: Vec<RawEdge>,
}

/// The lowest free lane that isn't stored, or a new one past the end.
fn free_lane(lanes: &mut Vec<Lane>, is_stored: &dyn Fn(usize) -> bool) -> usize {
    if let Some(index) =
        (0..lanes.len()).find(|&index| lanes[index] == Lane::Free && !is_stored(index))
    {
        return index;
    }
    while is_stored(lanes.len()) {
        lanes.push(Lane::Stored);
    }
    lanes.push(Lane::Free);
    lanes.len() - 1
}

fn as_lane(index: usize) -> i32 {
    i32::try_from(index).unwrap_or(i32::MAX)
}

fn pack_lanes(
    commits: &[LayoutCommit],
    histories: &[Vec<usize>],
    parents: &[Vec<Option<usize>>],
    stored: &Stored,
) -> Packed {
    let frozen_active = !stored.is_empty();
    let mut lane_of = vec![0; parents.len()];
    let mut edges = Vec::new();
    let mut lane_base: i32 = 0;

    for slice in histories {
        let mut lanes: Vec<Lane> = Vec::new();
        let local = |lane: i32| usize::try_from(lane - lane_base).ok();
        if frozen_active {
            for &index in slice {
                if let Some(target) = stored.of[index].and_then(|position| local(position.lane_idx))
                {
                    if lanes.len() <= target {
                        lanes.resize(target + 1, Lane::Free);
                    }
                    lanes[target] = Lane::Stored;
                }
            }
        }
        let base = lane_base;
        let is_stored =
            |index: usize| frozen_active && stored.lanes.contains(&(base + as_lane(index)));

        for &index in slice {
            let mut mine = None;
            if let Some(position) = stored.of[index] {
                // A stored commit keeps its lane. Other lanes its children kept for it are
                // free again.
                let target = local(position.lane_idx);
                for (lane_index, lane) in lanes.iter_mut().enumerate() {
                    if *lane == Lane::For(index) && Some(lane_index) != target {
                        *lane = Lane::Free;
                    }
                }
                if let Some(target) = target {
                    if lanes.len() <= target {
                        lanes.resize(target + 1, Lane::Free);
                    }
                    mine = Some(target);
                }
            } else {
                for (lane_index, lane) in lanes.iter_mut().enumerate() {
                    if *lane == Lane::For(index) {
                        if mine.is_none() {
                            mine = Some(lane_index);
                        } else {
                            *lane = Lane::Free;
                        }
                    }
                }
                // A new commit on a stored first parent continues its lane, while nothing
                // else has taken it.
                if mine.is_none() && frozen_active {
                    mine = commits[index]
                        .parent_shas
                        .first()
                        .and_then(|first| stored.by_sha.get(first))
                        .and_then(|position| local(position.lane_idx))
                        .filter(|&target| lanes.get(target) == Some(&Lane::Stored));
                }
            }
            let mine = mine.unwrap_or_else(|| free_lane(&mut lanes, &is_stored));
            let lane = lane_base + as_lane(mine);
            lane_of[index] = lane;

            match parents[index].split_first() {
                Some((&first, rest)) => {
                    edges.push(RawEdge {
                        child: index,
                        parent_index: 0,
                        parent: first,
                        to_lane: lane,
                    });
                    lanes[mine] = first.map_or(Lane::Free, Lane::For);
                    for (offset, &parent) in rest.iter().enumerate() {
                        let theirs = free_lane(&mut lanes, &is_stored);
                        edges.push(RawEdge {
                            child: index,
                            parent_index: offset + 1,
                            parent,
                            to_lane: lane_base + as_lane(theirs),
                        });
                        lanes[theirs] = parent.map_or(Lane::Free, Lane::For);
                    }
                }
                None => lanes[mine] = Lane::Free,
            }
        }
        lane_base += as_lane(lanes.len());
    }
    Packed {
        lanes: lane_of,
        edges,
    }
}
