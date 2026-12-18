//! People: the user's saved list of people they follow, and what GitHub shows of people
//! with the user's token: search, profiles, suggestions, contribution calendars and who
//! follows the user.
//!
//! Every query on the saved list names the user, so another user's list is never seen
//! or changed.

use std::collections::HashSet;

use futures_util::future::{join_all, try_join};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;

use crate::{
    Database, Error,
    date::Timestamp,
    github::{Address, AsUser, GitHubError, Method},
    new_id,
};

/// The most people suggested at once.
const SUGGESTIONS: usize = 10;

/// Someone on the user's saved list.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct FollowedUser {
    pub id: String,
    #[sqlx(rename = "userId")]
    pub user_id: String,
    /// Their GitHub login.
    pub login: String,
    #[sqlx(rename = "followedAt")]
    pub followed_at: Timestamp,
}

/// From `GET /api/user-vault`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct FollowedUsers {
    /// The latest saved first.
    pub users: Vec<FollowedUser>,
}

/// The body of `POST /api/user-vault`.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Type)]
pub struct NewFollowedUser {
    pub login: String,
}

/// Someone GitHub found, or suggests, from `GET /api/github/users?search` and `?suggest`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct UserSummary {
    pub login: String,
    pub avatar_url: String,
    pub name: Option<String>,
    pub bio: Option<String>,
    pub public_repos: i32,
    pub followers: i32,
}

/// From `GET /api/github/users?search` and `?suggest`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct UserList {
    pub users: Vec<UserSummary>,
}

/// From `GET /api/github/users?login`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct UserProfile {
    pub login: String,
    pub avatar_url: String,
    pub name: Option<String>,
    pub bio: Option<String>,
    pub public_repos: i32,
    pub followers: i32,
    pub following: i32,
    pub company: Option<String>,
    pub location: Option<String>,
    pub blog: Option<String>,
    /// Up to six, empty when GitHub doesn't give them.
    #[serde(rename = "pinnedRepos")]
    pub pinned_repos: Vec<PinnedRepo>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PinnedRepo {
    pub name: String,
    pub description: Option<String>,
    pub stargazer_count: i32,
    pub primary_language: Option<Language>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Language {
    pub name: String,
    pub color: Option<String>,
}

/// Someone who follows the user, from `GET /api/github/users/followers`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Follower {
    pub login: String,
    #[serde(rename = "avatar_url")]
    pub avatar_url: String,
    /// Whether the user follows them too.
    pub following_back: bool,
}

/// From `GET /api/github/users/followers`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Followers {
    /// In GitHub's order.
    pub followers: Vec<Follower>,
}

/// A contribution calendar, from `GET /api/github/users/{login}/contributions`. Empty for
/// a login that isn't a user's, such as an organisation's.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Contributions {
    pub total_contributions: i32,
    pub weeks: Vec<ContributionWeek>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ContributionWeek {
    pub contribution_days: Vec<ContributionDay>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct ContributionDay {
    /// `YYYY-MM-DD`, as GitHub sends it.
    pub date: String,
    pub count: i32,
    /// The colour GitHub gives the day.
    pub color: String,
}

impl Database {
    /// The user's saved people, the latest saved first.
    pub async fn followed_users(&self, user_id: &str) -> Result<FollowedUsers, Error> {
        let users = sqlx::query_as(
            "SELECT id, userId, login, followedAt FROM FollowedUser
             WHERE userId = ? ORDER BY followedAt DESC",
        )
        .bind(user_id)
        .fetch_all(self.pool())
        .await?;
        Ok(FollowedUsers { users })
    }

    /// Saves `login` to the user's list, unless it's there already, which the database's
    /// unique index decides. Returns the saved row, new or old.
    pub async fn save_followed_user(
        &self,
        user_id: &str,
        login: &str,
    ) -> Result<FollowedUser, Error> {
        sqlx::query(
            "INSERT INTO FollowedUser (id, userId, login, followedAt) VALUES (?, ?, ?, ?)
             ON CONFLICT (userId, login) DO NOTHING",
        )
        .bind(new_id())
        .bind(user_id)
        .bind(login)
        .bind(Timestamp::now())
        .execute(self.pool())
        .await?;
        Ok(sqlx::query_as(
            "SELECT id, userId, login, followedAt FROM FollowedUser
             WHERE userId = ? AND login = ?",
        )
        .bind(user_id)
        .bind(login)
        .fetch_one(self.pool())
        .await?)
    }

    /// Takes `login` off the user's list. Another user's list keeps it.
    pub async fn forget_followed_user(&self, user_id: &str, login: &str) -> Result<(), Error> {
        sqlx::query("DELETE FROM FollowedUser WHERE userId = ? AND login = ?")
            .bind(user_id)
            .bind(login)
            .execute(self.pool())
            .await?;
        Ok(())
    }

    /// The owners of the user's saved repos that aren't on their saved list yet, in the
    /// order the repos were saved, each once.
    pub async fn unsaved_repo_owners(&self, user_id: &str) -> Result<Vec<String>, Error> {
        let owners: Vec<String> =
            sqlx::query_scalar("SELECT owner FROM Repo WHERE userId = ? ORDER BY rowid")
                .bind(user_id)
                .fetch_all(self.pool())
                .await?;
        let saved: HashSet<String> =
            sqlx::query_scalar("SELECT login FROM FollowedUser WHERE userId = ?")
                .bind(user_id)
                .fetch_all(self.pool())
                .await?
                .into_iter()
                .collect();
        let mut seen = HashSet::new();
        Ok(owners
            .into_iter()
            .filter(|owner| seen.insert(owner.clone()))
            .filter(|owner| !saved.contains(owner))
            .collect())
    }
}

/// GitHub's numbers as the API sends them. The generated TypeScript has no 64-bit integers.
fn count(value: Option<&Value>) -> i32 {
    value
        .and_then(Value::as_i64)
        .map(|number| i32::try_from(number).unwrap_or(i32::MAX))
        .unwrap_or(0)
}

fn text(value: Option<&Value>) -> Option<String> {
    value.and_then(Value::as_str).map(str::to_owned)
}

/// A field that is missing, `null` or empty counts as missing, as `||` treats it.
fn present(value: Option<&Value>) -> Option<String> {
    text(value).filter(|text| !text.is_empty())
}

fn user_address(login: &str) -> Address {
    Address::new(&["users", login])
}

const PINNED_QUERY: &str = "query($login: String!) {
  user(login: $login) {
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes {
        ... on Repository {
          name
          description
          stargazerCount
          primaryLanguage { name color }
        }
      }
    }
  }
}";

const CONTRIBUTIONS_QUERY: &str = "query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            color
          }
        }
      }
    }
  }
}";

/// What GitHub's GraphQL API says for a login that isn't a user's.
const NOT_A_USER: &str = "Could not resolve to a User";

impl AsUser<'_> {
    /// Follows `login` on GitHub.
    pub async fn follow(&self, login: &str) -> Result<(), GitHubError> {
        let address = Address::new(&["user", "following", login]);
        self.change(Method::PUT, &address, None::<&Value>)
            .await
            .map(drop)
    }

    /// Stops following `login` on GitHub.
    pub async fn unfollow(&self, login: &str) -> Result<(), GitHubError> {
        let address = Address::new(&["user", "following", login]);
        self.change(Method::DELETE, &address, None::<&Value>)
            .await
            .map(drop)
    }

    /// The first ten of GitHub's users that match `query`.
    pub async fn search_users(&self, query: &str) -> Result<UserList, GitHubError> {
        let address = Address::new(&["search", "users"])
            .with("q", query)
            .with("per_page", 10);
        let found: Value = self.get_json(&address).await?;
        let users = found
            .get("items")
            .and_then(Value::as_array)
            .map(Vec::as_slice)
            .unwrap_or_default()
            .iter()
            .map(|user| UserSummary {
                login: text(user.get("login")).unwrap_or_default(),
                avatar_url: text(user.get("avatar_url")).unwrap_or_default(),
                name: present(user.get("name")),
                bio: present(user.get("bio")),
                public_repos: count(user.get("public_repos")),
                followers: count(user.get("followers")),
            })
            .collect();
        Ok(UserList { users })
    }

    /// Someone's profile, with their pinned repos when GitHub gives them.
    pub async fn user_profile(&self, login: &str) -> Result<UserProfile, GitHubError> {
        let user: Value = self.get_json(&user_address(login)).await?;
        let pinned_repos = match self.graphql(PINNED_QUERY, json!({ "login": login })).await {
            Ok(answer) if answer.errors.is_empty() => answer
                .data
                .pointer("/user/pinnedItems/nodes")
                .and_then(|nodes| Vec::<PinnedRepo>::deserialize(nodes).ok())
                .unwrap_or_default(),
            Ok(answer) => {
                tracing::warn!(errors = ?answer.errors, "GitHub didn't give the pinned repos");
                Vec::new()
            }
            Err(failure) => {
                tracing::warn!(%failure, "GitHub didn't give the pinned repos");
                Vec::new()
            }
        };
        Ok(UserProfile {
            login: text(user.get("login")).unwrap_or_default(),
            avatar_url: text(user.get("avatar_url")).unwrap_or_default(),
            name: text(user.get("name")),
            bio: text(user.get("bio")),
            public_repos: count(user.get("public_repos")),
            followers: count(user.get("followers")),
            following: count(user.get("following")),
            company: text(user.get("company")),
            location: text(user.get("location")),
            blog: text(user.get("blog")),
            pinned_repos,
        })
    }

    /// The people that `owners` name, as GitHub shows them, without those GitHub
    /// doesn't show: up to ten.
    pub async fn suggest_users(&self, owners: &[String]) -> UserList {
        let addresses: Vec<Address> = owners
            .iter()
            .take(SUGGESTIONS)
            .map(|login| user_address(login))
            .collect();
        let asked = addresses
            .iter()
            .map(|address| self.get_json::<Value>(address));
        let users = join_all(asked)
            .await
            .into_iter()
            .filter_map(|answer| match answer {
                Ok(user) => Some(UserSummary {
                    login: text(user.get("login")).unwrap_or_default(),
                    avatar_url: text(user.get("avatar_url")).unwrap_or_default(),
                    name: text(user.get("name")),
                    bio: text(user.get("bio")),
                    public_repos: count(user.get("public_repos")),
                    followers: count(user.get("followers")),
                }),
                Err(failure) => {
                    tracing::info!(%failure, "A suggested user is left out");
                    None
                }
            })
            .collect();
        UserList { users }
    }

    /// Everyone who follows the user, from every page, and whether the user follows them.
    pub async fn followers(&self) -> Result<Followers, GitHubError> {
        let followers = Address::new(&["user", "followers"]).with("per_page", 100);
        let following = Address::new(&["user", "following"]).with("per_page", 100);
        let (followers, following) = try_join(
            self.get_all_pages(&followers),
            self.get_all_pages(&following),
        )
        .await?;
        let following: HashSet<String> = following
            .iter()
            .filter_map(|user| text(user.get("login")))
            .collect();
        let followers = followers
            .iter()
            .map(|user| {
                let login = text(user.get("login")).unwrap_or_default();
                Follower {
                    following_back: following.contains(&login),
                    login,
                    avatar_url: text(user.get("avatar_url")).unwrap_or_default(),
                }
            })
            .collect();
        Ok(Followers { followers })
    }

    /// Someone's contribution calendar. A login that isn't a user's, such as an
    /// organisation's, has an empty one.
    pub async fn contributions(&self, login: &str) -> Result<Contributions, GitHubError> {
        let answer = self
            .graphql(CONTRIBUTIONS_QUERY, json!({ "login": login }))
            .await?;
        if answer.error_mentions(NOT_A_USER) {
            return Ok(Contributions::default());
        }
        if !answer.errors.is_empty() {
            return Err(GitHubError::Failed(format!(
                "GitHub's GraphQL API answered with errors: {}",
                answer.errors.join("; ")
            )));
        }
        let calendar = answer
            .data
            .pointer("/user/contributionsCollection/contributionCalendar")
            .ok_or_else(|| GitHubError::Failed("GitHub sent no calendar".to_owned()))?;
        let weeks = calendar
            .get("weeks")
            .and_then(Value::as_array)
            .map(Vec::as_slice)
            .unwrap_or_default()
            .iter()
            .map(|week| ContributionWeek {
                contribution_days: week
                    .get("contributionDays")
                    .and_then(Value::as_array)
                    .map(Vec::as_slice)
                    .unwrap_or_default()
                    .iter()
                    .map(|day| ContributionDay {
                        date: text(day.get("date")).unwrap_or_default(),
                        count: count(day.get("contributionCount")),
                        color: text(day.get("color")).unwrap_or_default(),
                    })
                    .collect(),
            })
            .collect();
        Ok(Contributions {
            total_contributions: count(calendar.get("totalContributions")),
            weeks,
        })
    }
}
