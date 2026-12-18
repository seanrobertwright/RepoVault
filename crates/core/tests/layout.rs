//! The commit graph's layout gives the same answer as the TypeScript engine, for the test
//! graphs that both read.

use std::{collections::HashMap, fs, path::Path};

use repovault_core::layout::{FrozenPosition, LayoutCommit, layout};
use serde_json::Value;

const GRAPHS: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../src/__tests__/fixtures/layout"
);

fn graphs() -> Vec<(String, Value)> {
    let mut files: Vec<_> = fs::read_dir(Path::new(GRAPHS))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|path| {
            path.extension()
                .is_some_and(|extension| extension == "json")
        })
        .collect();
    files.sort();
    files
        .into_iter()
        .map(|path| {
            let graph: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
            (
                path.file_stem().unwrap().to_string_lossy().into_owned(),
                graph,
            )
        })
        .collect()
}

fn commits(graph: &Value) -> Vec<LayoutCommit> {
    graph["commits"]
        .as_array()
        .unwrap()
        .iter()
        .map(|commit| LayoutCommit {
            sha: commit["sha"].as_str().unwrap().to_owned(),
            committer_date: commit["committerDate"].as_i64().unwrap(),
            parent_shas: commit["parentShas"]
                .as_array()
                .unwrap()
                .iter()
                .map(|sha| sha.as_str().unwrap().to_owned())
                .collect(),
            unreachable: commit["unreachable"].as_bool().unwrap(),
        })
        .collect()
}

fn frozen(graph: &Value) -> HashMap<String, FrozenPosition> {
    graph["frozen"]
        .as_array()
        .map(|frozen| {
            frozen
                .iter()
                .map(|position| {
                    let number =
                        |key: &str| i32::try_from(position[key].as_i64().unwrap()).unwrap();
                    (
                        position["sha"].as_str().unwrap().to_owned(),
                        FrozenPosition {
                            lane_idx: number("laneIdx"),
                            row: number("row"),
                        },
                    )
                })
                .collect()
        })
        .unwrap_or_default()
}

#[test]
fn every_shared_graph_gets_the_layout_typescript_gives_it() {
    let graphs = graphs();
    assert!(graphs.len() >= 12, "found {} graphs", graphs.len());
    for (name, graph) in graphs {
        let result = layout(&commits(&graph), &frozen(&graph)).unwrap();
        assert_eq!(
            serde_json::to_value(&result).unwrap(),
            graph["expected"],
            "{name}"
        );
    }
}

#[test]
fn a_cycle_is_refused() {
    let commit = |sha: &str, parent: &str| LayoutCommit {
        sha: sha.to_owned(),
        committer_date: 0,
        parent_shas: vec![parent.to_owned()],
        unreachable: false,
    };
    assert!(layout(&[commit("a", "b"), commit("b", "a")], &HashMap::new()).is_err());
}

#[test]
fn a_long_chain_does_not_overflow_the_stack() {
    let commits: Vec<_> = (0..20_000)
        .map(|index| LayoutCommit {
            sha: format!("{index:05}"),
            committer_date: index,
            parent_shas: if index == 0 {
                vec![]
            } else {
                vec![format!("{:05}", index - 1)]
            },
            unreachable: false,
        })
        .collect();
    let result = layout(&commits, &HashMap::new()).unwrap();
    assert_eq!(result.lane_count, 1);
    assert_eq!(result.positions.last().unwrap().row, 19_999);
}

fn commit(sha: &str, committer_date: i64, parent_shas: &[&str]) -> LayoutCommit {
    LayoutCommit {
        sha: sha.to_owned(),
        committer_date,
        parent_shas: parent_shas.iter().map(|&sha| sha.to_owned()).collect(),
        unreachable: false,
    }
}

#[test]
fn a_child_dated_before_its_parents_still_sits_above_them() {
    // Clock skew or a rebase: both parents are newer than the merge that has them.
    let commits = [
        commit("old-parent", 2000, &[]),
        commit("mid", 1500, &["old-parent"]),
        commit("new-parent", 1800, &["old-parent"]),
        commit("child", 1000, &["mid", "new-parent"]),
    ];
    let result = layout(&commits, &HashMap::new()).unwrap();
    let row = |sha: &str| {
        result
            .positions
            .iter()
            .find(|position| position.sha == sha)
            .unwrap()
            .row
    };
    assert_eq!(row("child"), 3);
    assert!(row("mid") > row("old-parent"));
    assert!(row("new-parent") > row("old-parent"));
    assert_eq!(row("old-parent"), 0);
}

#[test]
fn stored_positions_give_the_same_layout_every_time() {
    let first = [
        commit("c1", 0, &[]),
        commit("c2", 1, &["c1"]),
        commit("c3", 2, &["c2"]),
        commit("s1", 3, &["c2"]),
    ];
    let stored = || -> HashMap<String, FrozenPosition> {
        layout(&first, &HashMap::new())
            .unwrap()
            .positions
            .into_iter()
            .map(|position| {
                (
                    position.sha,
                    FrozenPosition {
                        lane_idx: position.lane_idx,
                        row: position.row,
                    },
                )
            })
            .collect()
    };
    let mut appended = first.to_vec();
    appended.push(commit("t4", 4, &["c3"]));
    // Each map hashes with a seed of its own, so its iteration order differs.
    let expected = layout(&appended, &stored()).unwrap();
    for _ in 0..20 {
        assert_eq!(layout(&appended, &stored()).unwrap(), expected);
    }
}
