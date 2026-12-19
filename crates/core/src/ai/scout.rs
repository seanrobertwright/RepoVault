//! Scout's answers in a chat: what Scout knows about the user, its tools, and an answer
//! streamed as typed [`ChatEvent`]s.
//!
//! An answer runs as background work (see [`crate::RunningWork`]), so the program can
//! list and cancel it. Dropping its [`ChatEvents`], as when the page that asked closes,
//! stops it and the request to the provider.

use std::{
    sync::Arc,
    time::{Duration, SystemTime},
};

use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use specta::Type;
use tokio::sync::mpsc;
use url::Url;

use super::{
    Ai, AnswerUsage, CliError, cli,
    providers::{Api, GITHUB_MODELS_ENDPOINT, provider},
    stream::{Conversation, Round, RoundError, Settings, Tool, Usage},
    trace::Generation,
    usage::Call,
};
use crate::{
    Database, Error, InstanceSetting,
    chat::{ChatMessage, ChatRole},
    date::Timestamp,
    github::{Address, GitHub, GitHubError},
    new_id,
    saved_repos::Suggestion,
    work::{RunningWork, WorkKind},
};

/// How many rounds of tools an answer may take, as in the Next.js version.
const MAX_ROUNDS: usize = 10;

/// What an answer asks of the provider. A program such as `agy` chooses for itself.
const MAX_TOKENS: u32 = 4096;
const TEMPERATURE: f32 = 0.7;

/// How long each of Scout's searches may take.
const TOOL_TIME_LIMIT: Duration = Duration::from_secs(10);

/// What the chat says when Antigravity couldn't reopen its session and started a new one.
const FORGOTTEN: &str = "Antigravity couldn't reopen this chat's session, so it started a new \
                         one and has forgotten the earlier messages. They are still saved here.";

/// What the usage list calls Scout's answers.
const FEATURE: &str = "scout-stream";

/// What `POST /api/chat/{id}/messages/stream` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct ScoutQuestion {
    pub content: Option<String>,
}

/// One event of an answer, in the order they happen. The web sends each as a server-sent
/// event named by `event`, with `data` as JSON.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(tag = "event", content = "data", rename_all = "snake_case")]
pub enum ChatEvent {
    /// The next piece of the answer's text.
    Text { content: String },
    /// Scout uses a tool. `query` is what it searches for, or the repo as `owner/name`.
    ToolCall { tool: String, query: String },
    /// Scout asks to use a tool that changes the user's data, and waits for the user to
    /// allow or deny it. `action` says what it will do. The answer covers this one call.
    Approval {
        id: String,
        tool: String,
        action: String,
    },
    /// Something the user should know about the chat, such as that Scout has forgotten
    /// its earlier messages.
    Notice { message: String },
    /// The repos Scout looked up, just before `done`.
    Repos { suggestions: Vec<ScoutSuggestion> },
    /// The answer is saved as the message with this ID. The last event.
    Done {
        #[serde(rename = "messageId")]
        message_id: String,
        usage: Option<AnswerUsage>,
    },
    /// The answer stopped. What had arrived stays as it was; nothing is saved. The last
    /// event.
    Error { message: String },
}

/// A repo that Scout suggests, with why.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ScoutSuggestion {
    pub repo: SuggestionRepo,
    /// What the answer says about it, or its description.
    pub why: String,
    /// Always 0. Kept for the UI that reads it.
    pub relevance_score: i32,
    /// Its first five topics.
    pub relevant_features: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionRepo {
    /// Always 0: the suggestion isn't a saved repo.
    pub github_id: i32,
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub description: Option<String>,
    pub url: String,
    pub language: Option<String>,
    #[specta(type = i32)]
    pub stargazers_count: i64,
    #[specta(type = i32)]
    pub forks_count: i64,
}

/// What `GET /api/pages/scout` answers: what the Scout page needs to know besides the
/// chats.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ScoutPage {
    /// Whether Scout can search the web. Without a SearXNG address it can't, and the page
    /// says how to turn it on.
    pub web_search: bool,
}

/// Why an answer didn't start.
#[derive(Debug, thiserror::Error)]
pub enum ReplyError {
    #[error("github_reauth_required")]
    NoGitHubToken,
    #[error("Session not found")]
    NoChat,
    #[error("Content required")]
    NoContent,
    #[error("No AI provider configured. Go to Settings → AI and select a provider.")]
    NoProvider,
    /// The provider needs a key, and there is none, or the provider is unknown.
    #[error("Failed to initialize AI provider \"{0}\". Check Settings → AI configuration.")]
    CantStart(String),
    /// GitHub Models, whose token `gh` can't give now.
    #[error(transparent)]
    Cli(#[from] CliError),
    #[error("{}", super::INVALID_ENDPOINT)]
    InvalidEndpoint,
    #[error(transparent)]
    Database(#[from] Error),
}

/// The events of one answer, as they happen. Dropping it stops the answer.
#[derive(Debug)]
pub struct ChatEvents {
    id: String,
    receiver: mpsc::UnboundedReceiver<ChatEvent>,
}

impl ChatEvents {
    /// The answer's ID among the running work.
    pub fn id(&self) -> &str {
        &self.id
    }

    /// The next event, or `None` after the last one, or once the answer was cancelled.
    pub async fn next(&mut self) -> Option<ChatEvent> {
        self.receiver.recv().await
    }
}

impl Ai {
    /// Saves the user's question in their chat, and starts Scout's answer. The question
    /// is saved even when the provider can't answer, as in the Next.js version.
    pub async fn start_reply(
        &self,
        github: Arc<GitHub>,
        user_id: &str,
        chat_id: &str,
        question: &ScoutQuestion,
    ) -> Result<ChatEvents, ReplyError> {
        let database = &self.0.database;
        if database.github_token(user_id).await?.is_none() {
            return Err(ReplyError::NoGitHubToken);
        }
        if database.chat_session(user_id, chat_id).await?.is_none() {
            return Err(ReplyError::NoChat);
        }
        let content = question
            .content
            .as_deref()
            .map(str::trim)
            .unwrap_or_default();
        if content.is_empty() {
            return Err(ReplyError::NoContent);
        }
        database
            .add_chat_message(user_id, chat_id, ChatRole::User, content, None)
            .await?
            .ok_or(ReplyError::NoChat)?;

        let settings = database.ai_settings(user_id, &self.0.key).await?;
        let search = self.search_address().await?;
        let system = system_prompt(&context(database, user_id).await?, search.is_some());
        let history = database.chat_messages(user_id, chat_id).await?;

        // A provider that answers only in chat, such as Antigravity, wins here.
        let chat_provider = provider(&settings.chat_provider, self.0.mode, self.0.policy)
            .filter(|chosen| chosen.chat_only);
        if let Some(chosen) = chat_provider {
            let way = Way::Agy(AgyChat {
                session: format!("{user_id}/{chat_id}"),
                saved_session: database.agy_session(user_id, chat_id).await?,
                instructions: system,
                message: content.to_owned(),
                with_history: with_history(&history, content),
            });
            let reply = Reply {
                ai: self.clone(),
                github,
                user_id: user_id.to_owned(),
                chat_id: chat_id.to_owned(),
                provider: chosen.id,
                model: chosen.default_model.to_owned(),
                search,
            };
            return Ok(self.start(reply, way));
        }

        if settings.provider == "none" {
            return Err(ReplyError::NoProvider);
        }
        let Some(choice) = self.choice(&settings) else {
            return Err(ReplyError::CantStart(settings.provider));
        };
        let model = if settings.model.is_empty() {
            choice.provider.default_model.to_owned()
        } else {
            settings.model
        };
        let conversation = match (choice.provider.api, choice.key, choice.endpoint) {
            (Api::Cli(program), _, _) => Conversation::Cli {
                program,
                transcript: transcript(&system, &history),
            },
            (Api::GitHubModels, _, _) => {
                let key = self.0.clis.github_token().await?;
                let mut messages = vec![json!({ "role": "system", "content": system })];
                messages.extend(history.iter().map(message));
                Conversation::OpenAi {
                    key,
                    endpoint: GITHUB_MODELS_ENDPOINT.to_owned(),
                    messages,
                }
            }
            (Api::Anthropic, Some(key), _) => Conversation::Anthropic {
                key,
                system,
                messages: history.iter().map(message).collect(),
            },
            (Api::OpenAi { .. }, Some(key), Some(endpoint)) => {
                // Checked again, in case the mode changed since the address was saved.
                if !super::is_allowed_endpoint(&endpoint, self.0.mode) {
                    return Err(ReplyError::InvalidEndpoint);
                }
                let mut messages = vec![json!({ "role": "system", "content": system })];
                messages.extend(history.iter().map(message));
                Conversation::OpenAi {
                    key,
                    endpoint,
                    messages,
                }
            }
            _ => return Err(ReplyError::CantStart(choice.provider.id.to_owned())),
        };
        let reply = Reply {
            ai: self.clone(),
            github,
            user_id: user_id.to_owned(),
            chat_id: chat_id.to_owned(),
            provider: choice.provider.id,
            model,
            search,
        };
        Ok(self.start(reply, Way::Rounds(conversation)))
    }

    /// Starts the answer as running work, written the `way` given, and returns its events.
    fn start(&self, reply: Reply, way: Way) -> ChatEvents {
        let database = &self.0.database;
        let (sender, receiver) = mpsc::unbounded_channel();
        let id = new_id();
        let work = RunningWork {
            id: id.clone(),
            kind: WorkKind::Reply {
                chat_id: reply.chat_id.clone(),
            },
            started_at: Timestamp::now(),
        };
        let user_id = reply.user_id.clone();
        database.work().start(work, &user_id, async move {
            tokio::select! {
                () = reply.run(way, &sender) => {}
                // Nobody reads the answer any more.
                () = sender.closed() => {}
            }
        });
        ChatEvents { id, receiver }
    }

    /// The SearXNG server that Scout searches the web with: the environment's, or else
    /// the one saved on the Settings → Instance page. `None` leaves web search out.
    async fn search_address(&self) -> Result<Option<Url>, Error> {
        if let Some(address) = &self.0.search_address {
            return Ok(Some(address.clone()));
        }
        let saved = self
            .0
            .database
            .instance_settings(&self.0.key)
            .await?
            .remove(&InstanceSetting::SearxngUrl);
        Ok(saved.and_then(|address| {
            use secrecy::ExposeSecret;
            Url::parse(address.expose_secret().trim()).ok()
        }))
    }

    /// What the Scout page needs to know besides the chats.
    pub async fn scout_page(&self) -> Result<ScoutPage, Error> {
        Ok(ScoutPage {
            web_search: self.search_address().await?.is_some(),
        })
    }
}

fn message(message: &ChatMessage) -> Value {
    json!({ "role": message.role, "content": message.content })
}

/// Adds a heading and then `messages`, one turn each, to the text a program reads.
fn push_history(text: &mut String, messages: &[ChatMessage]) {
    text.push_str("## The conversation so far");
    for message in messages {
        let who = match message.role {
            ChatRole::User => "User",
            ChatRole::Assistant => "Assistant",
        };
        cli::push_turn(text, who, &message.content);
    }
}

/// Scout's instructions and the chat so far, as text for a program.
fn transcript(system: &str, history: &[ChatMessage]) -> String {
    let mut transcript = format!("{system}\n\n");
    push_history(&mut transcript, history);
    transcript
}

/// The message, and what came before it in the chat, as the text of a session's first
/// turn. A session that starts in a chat with earlier messages, as after `agy` stopped,
/// is told what they were.
fn with_history(history: &[ChatMessage], content: &str) -> String {
    let earlier = &history[..history.len().saturating_sub(1)];
    if earlier.is_empty() {
        return content.to_owned();
    }
    let mut text = String::new();
    push_history(&mut text, earlier);
    text.push_str("\n\n## The user's new message\n\n");
    text.push_str(content);
    text
}

/// How an answer is written.
enum Way {
    /// In rounds: RepoVault asks the provider again with the results of the tools it
    /// asked for.
    Rounds(Conversation),
    /// In one turn of the chat's session in `agy`, which runs its own loop and asks for
    /// RepoVault's tools through the bridge.
    Agy(AgyChat),
}

/// What a turn in `agy` wrote, for its trace and for saving the answer.
#[derive(Default)]
struct AgyAnswer {
    /// The text the turn sent, once it started.
    prompt: Option<String>,
    text: String,
    /// The tools it asked for, as its trace shows them.
    tool_calls: Vec<Value>,
    looked_up: Vec<RepoDetail>,
}

struct AgyChat {
    /// Names the chat's session.
    session: String,
    /// `agy`'s ID of the chat's session, saved when an earlier answer started it.
    saved_session: Option<String>,
    instructions: String,
    message: String,
    with_history: String,
}

/// One answer being written.
struct Reply {
    ai: Ai,
    github: Arc<GitHub>,
    user_id: String,
    chat_id: String,
    provider: &'static str,
    model: String,
    search: Option<Url>,
}

impl Reply {
    async fn run(self, way: Way, events: &mpsc::UnboundedSender<ChatEvent>) {
        let mut tools = tools(self.search.is_some());
        let answered = match way {
            Way::Rounds(conversation) => self.answer_in_rounds(conversation, events, &tools).await,
            Way::Agy(chat) => {
                tools.push(save_repo_tool());
                self.answer_in_agy(&chat, events, &tools).await
            }
        };
        if let Err(message) = answered {
            // Nobody may be listening any more, which is fine.
            let _ = events.send(ChatEvent::Error { message });
        }
    }

    /// Writes the answer in rounds, asking the provider again with the results of the
    /// tools it asked for.
    async fn answer_in_rounds(
        &self,
        mut conversation: Conversation,
        events: &mpsc::UnboundedSender<ChatEvent>,
        tools: &[Tool],
    ) -> Result<(), String> {
        let settings = Settings {
            model: &self.model,
            max_tokens: MAX_TOKENS,
            temperature: TEMPERATURE,
            tools,
        };
        let mut text = String::new();
        let mut looked_up: Vec<RepoDetail> = Vec::new();
        for _ in 0..MAX_ROUNDS {
            let started = SystemTime::now();
            let round = conversation
                .round(&self.ai, &settings, &mut |piece| {
                    text.push_str(piece);
                    let _ = events.send(ChatEvent::Text {
                        content: piece.to_owned(),
                    });
                })
                .await;
            self.trace(&conversation, &settings, started, &round);
            let round = round.map_err(|failure| failure.to_string())?;
            if round.tool_calls.is_empty() {
                let usage = round.usage;
                return self.finish(events, &text, &looked_up, usage).await;
            }
            let mut results = Vec::new();
            for call in &round.tool_calls {
                let _ = events.send(ChatEvent::ToolCall {
                    tool: call.name.clone(),
                    query: query_of(&call.input),
                });
                results.push(self.use_tool(&call.name, &call.input, &mut looked_up).await);
            }
            conversation.add_round(&round, &results);
        }
        Err("Max tool call rounds exceeded".to_owned())
    }

    /// Writes the answer in one turn of the chat's session in `agy`, running the tools
    /// it asks for as it asks.
    async fn answer_in_agy(
        &self,
        chat: &AgyChat,
        events: &mpsc::UnboundedSender<ChatEvent>,
        tools: &[Tool],
    ) -> Result<(), String> {
        let started = SystemTime::now();
        let mut answer = AgyAnswer::default();
        let done = self.agy_turn(chat, events, tools, &mut answer).await;
        self.trace_agy(chat, started, &answer, &done);
        if matches!(done, Err(CliError::UsedOwnTool(_))) {
            // `agy` broke the rules in that session, so it is never reopened.
            let forgotten = self
                .ai
                .0
                .database
                .forget_agy_session(&self.user_id, &self.chat_id)
                .await;
            if let Err(failure) = forgotten {
                tracing::error!(%failure, "A broken Antigravity session couldn't be forgotten");
            }
        }
        let usage = done.map_err(|failure| failure.to_string())?;
        self.finish(events, &answer.text, &answer.looked_up, usage)
            .await
    }

    /// Runs the turn, keeping what it wrote and the tools it used in `answer`. The turn
    /// has ended when this returns, so the next answer may start while this one is saved.
    async fn agy_turn(
        &self,
        chat: &AgyChat,
        events: &mpsc::UnboundedSender<ChatEvent>,
        tools: &[Tool],
        answer: &mut AgyAnswer,
    ) -> Result<Option<Usage>, CliError> {
        let mut turn = self
            .ai
            .0
            .clis
            .agy_turn(cli::TurnRequest {
                chat: &chat.session,
                instructions: &chat.instructions,
                message: chat.message.clone(),
                message_with_history: chat.with_history.clone(),
                tools,
                saved_session: chat.saved_session.clone(),
            })
            .await?;
        answer.prompt = Some(turn.prompt().to_owned());
        if chat.saved_session.as_deref() != Some(turn.session_id()) {
            // Saved before the answer, so that a crash part way can still reopen it.
            let saved = self
                .ai
                .0
                .database
                .save_agy_session(&self.user_id, &self.chat_id, turn.session_id())
                .await;
            if let Err(failure) = saved {
                tracing::error!(%failure, "The chat's Antigravity session couldn't be saved");
            }
        }
        if turn.forgot_history() {
            let _ = events.send(ChatEvent::Notice {
                message: FORGOTTEN.to_owned(),
            });
        }
        loop {
            match turn.next().await? {
                cli::TurnEvent::Text(piece) => {
                    answer.text.push_str(&piece);
                    let _ = events.send(ChatEvent::Text { content: piece });
                }
                cli::TurnEvent::Tool(request) => {
                    answer
                        .tool_calls
                        .push(json!({ "name": request.name, "input": request.input }));
                    let result = match change_of(&request.name, &request.input) {
                        Some(change) => self.change(&mut turn, events, &request, change).await,
                        None => {
                            let _ = events.send(ChatEvent::ToolCall {
                                tool: request.name.clone(),
                                query: query_of(&request.input),
                            });
                            self.use_tool(&request.name, &request.input, &mut answer.looked_up)
                                .await
                        }
                    };
                    let _ = request.reply.send(result);
                }
                cli::TurnEvent::Done(usage) => return Ok(usage),
            }
        }
    }

    /// Asks the user whether a tool that changes their data may run, and runs it once if
    /// they allow it. The time it waits for them doesn't count towards the turn's limits.
    /// Returns the tool's result as JSON text.
    async fn change(
        &self,
        turn: &mut cli::AgyTurn,
        events: &mpsc::UnboundedSender<ChatEvent>,
        request: &cli::ToolRequest,
        change: Change,
    ) -> String {
        let pending = self.ai.0.approvals.ask(&self.user_id, &self.chat_id);
        let _ = events.send(ChatEvent::Approval {
            id: pending.id().to_owned(),
            tool: request.name.clone(),
            action: change.action(),
        });
        if !turn.outside_limits(pending.allowed()).await {
            return json!({ "error": "The user denied this." }).to_string();
        }
        let _ = events.send(ChatEvent::ToolCall {
            tool: request.name.clone(),
            query: query_of(&request.input),
        });
        let result = match change {
            Change::SaveRepo { owner, repo } => self.save_repo(&owner, &repo).await,
        };
        match result {
            Ok(value) => value.to_string(),
            Err(error) => json!({ "error": error }).to_string(),
        }
    }

    /// Saves a repo from GitHub to the user's vault.
    async fn save_repo(&self, owner: &str, repo: &str) -> Result<Value, String> {
        let address = Address::new(&["repos".to_owned(), owner.to_owned(), repo.to_owned()]);
        let found: GitHubRepo = self
            .github_get(&address)
            .await
            .map_err(|status| format!("GitHub repo info returned {status}"))?;
        let github_id = found
            .id
            .and_then(|id| i32::try_from(id).ok())
            .ok_or("GitHub gave no ID for the repo")?;
        let count = |count: Option<i64>| {
            i32::try_from(count.unwrap_or_default()).unwrap_or(i32::MAX)
        };
        let suggestion = Suggestion {
            github_id,
            full_name: found.full_name.clone().unwrap_or_default(),
            name: found.name.clone().unwrap_or_default(),
            owner: found
                .owner
                .as_ref()
                .map(|owner| owner.login.clone())
                .unwrap_or_default(),
            url: found.html_url.clone().unwrap_or_default(),
            description: Some(found.description.clone()),
            language: Some(found.language.clone()),
            stargazers_count: count(found.stargazers_count),
            forks_count: count(found.forks_count),
        };
        let saved = self
            .ai
            .0
            .database
            .save_suggestion(&self.user_id, &suggestion, None)
            .await
            .map_err(|failure| {
                tracing::error!(%failure, "Scout couldn't save a repo");
                "The repo couldn't be saved.".to_owned()
            })?;
        Ok(json!({ "saved": saved.public.full_name }))
    }

    /// Sends the turn's trace to Langfuse, when it's set up, as one call to `agy`. Its
    /// output has the tools `agy` used, after its text.
    fn trace_agy(
        &self,
        chat: &AgyChat,
        started: SystemTime,
        answer: &AgyAnswer,
        done: &Result<Option<Usage>, CliError>,
    ) {
        let output = match done {
            Ok(_) if answer.tool_calls.is_empty() => Ok(answer.text.clone()),
            Ok(_) => Ok(json!({ "text": answer.text, "toolCalls": answer.tool_calls }).to_string()),
            Err(failure) => Err(failure.to_string()),
        };
        // The message as `agy` got it, or as the turn would have sent it to a new session.
        let message = answer.prompt.as_deref().unwrap_or(&chat.with_history);
        self.ai.trace(&Generation {
            name: cli::CliProgram::Agy.name(),
            provider: self.provider,
            feature: FEATURE,
            model: &self.model,
            // What a program is asked, as for the other programs: it chooses for itself.
            max_tokens: MAX_TOKENS,
            temperature: TEMPERATURE,
            input: json!({ "system": chat.instructions, "message": message }),
            output: output.as_deref().map_err(Clone::clone),
            usage: done.as_ref().ok().copied().flatten(),
            started,
            // `agy` signs in by itself, so the call carries no key.
            secrets: &[],
        });
    }

    /// Sends one round's trace to Langfuse, when it's set up. A round that asked for tools
    /// has them in its output, after its text.
    fn trace(
        &self,
        conversation: &Conversation,
        settings: &Settings<'_>,
        started: SystemTime,
        round: &Result<Round, RoundError>,
    ) {
        let output = round.as_ref().map(|round| {
            if round.tool_calls.is_empty() {
                return round.text.clone();
            }
            let calls: Vec<Value> = round
                .tool_calls
                .iter()
                .map(|call| json!({ "name": call.name, "input": call.input }))
                .collect();
            json!({ "text": round.text, "toolCalls": calls }).to_string()
        });
        let request = conversation.request();
        self.ai.trace(&Generation {
            name: request.name,
            provider: self.provider,
            feature: FEATURE,
            model: &self.model,
            max_tokens: settings.max_tokens,
            temperature: settings.temperature,
            input: request.input,
            output: output.as_deref().map_err(ToString::to_string),
            usage: round.as_ref().ok().and_then(|round| round.usage),
            started,
            secrets: &request.key.into_iter().collect::<Vec<_>>(),
        });
    }

    /// Saves the answer and its suggestions, records what it cost, and says it is done.
    async fn finish(
        &self,
        events: &mpsc::UnboundedSender<ChatEvent>,
        text: &str,
        looked_up: &[RepoDetail],
        usage: Option<Usage>,
    ) -> Result<(), String> {
        let suggestions: Vec<ScoutSuggestion> = looked_up
            .iter()
            .map(|repo| suggestion(repo, text))
            .collect();
        let repo_results = (!suggestions.is_empty())
            .then(|| serde_json::to_string(&suggestions).expect("suggestions are JSON"));
        if !suggestions.is_empty() {
            let _ = events.send(ChatEvent::Repos { suggestions });
        }
        let database = &self.ai.0.database;
        let saved = database
            .add_chat_message(
                &self.user_id,
                &self.chat_id,
                ChatRole::Assistant,
                text,
                repo_results.as_deref(),
            )
            .await;
        let message_id = match saved {
            Ok(Some(id)) => id,
            // The chat was deleted while Scout answered.
            Ok(None) => return Err("Session not found".to_owned()),
            Err(failure) => return Err(not_saved(&failure)),
        };
        if let Some(Usage {
            input_tokens,
            output_tokens,
        }) = usage
        {
            let call = Call {
                feature: FEATURE,
                provider: self.provider,
                model: &self.model,
                input_tokens,
                output_tokens,
            };
            if let Err(failure) = database.record_ai_call(&self.user_id, &call).await {
                return Err(not_saved(&failure));
            }
        }
        let _ = events.send(ChatEvent::Done {
            message_id,
            usage: usage.map(|usage| AnswerUsage {
                input_tokens: usage.input_tokens,
                output_tokens: usage.output_tokens,
            }),
        });
        Ok(())
    }

    /// Runs one of Scout's tools, and returns its result as JSON text. A tool that fails
    /// says why in an `error`, so that the model can try another way.
    async fn use_tool(&self, name: &str, input: &Value, looked_up: &mut Vec<RepoDetail>) -> String {
        let result = match name {
            "web_search" if self.search.is_some() => self.web_search(input).await,
            "github_search" => self.github_search(input).await,
            "github_repo_info" => self.github_repo_info(input, looked_up).await,
            _ => Err(format!("Unknown tool: {name}")),
        };
        match result {
            Ok(value) => value.to_string(),
            Err(error) => json!({ "error": error }).to_string(),
        }
    }

    async fn web_search(&self, input: &Value) -> Result<Value, String> {
        let address = self.search.as_ref().ok_or("Web search is off")?;
        let mut url = address
            .join("/search")
            .map_err(|error| format!("Web search failed: {error}"))?;
        url.query_pairs_mut()
            .append_pair("q", &text_of(&input["query"]))
            .append_pair("format", "json")
            .append_pair("categories", "it");
        let response = self
            .ai
            .0
            .http
            .get(url.as_str())
            .map_err(|_| "Web search failed: the address can't be reached".to_owned())?
            .timeout(TOOL_TIME_LIMIT)
            .send()
            .await
            .map_err(|error| {
                if error.is_timeout() {
                    "Web search timed out".to_owned()
                } else {
                    format!("Web search failed: {error}")
                }
            })?;
        if !response.status().is_success() {
            return Err(format!("SearXNG returned {}", response.status().as_u16()));
        }
        let body: SearchResults = response
            .json()
            .await
            .map_err(|error| format!("Web search failed: {error}"))?;
        let results: Vec<WebResult> = body
            .results
            .into_iter()
            .take(10)
            .map(|result| WebResult {
                title: result.title.unwrap_or_default(),
                url: result.url.unwrap_or_default(),
                snippet: result.content.unwrap_or_default(),
            })
            .collect();
        Ok(json!(results))
    }

    async fn github_search(&self, input: &Value) -> Result<Value, String> {
        let mut query = text_of(&input["query"]);
        if is_truthy(&input["language"]) {
            query.push_str(&format!(" language:{}", text_of(&input["language"])));
        }
        if is_truthy(&input["minStars"]) {
            query.push_str(&format!(" stars:>={}", text_of(&input["minStars"])));
        }
        let address = Address::new(&["search", "repositories"])
            .with("q", query)
            .with("sort", "stars")
            .with("order", "desc")
            .with("per_page", 15);
        let found: FoundRepos = self
            .github_get(&address)
            .await
            .map_err(|status| format!("GitHub search returned {status}"))?;
        let results: Vec<RepoSummary> = found
            .items
            .into_iter()
            .take(15)
            .map(|repo| RepoDetail::from(repo).summary)
            .collect();
        Ok(json!(results))
    }

    async fn github_repo_info(
        &self,
        input: &Value,
        looked_up: &mut Vec<RepoDetail>,
    ) -> Result<Value, String> {
        let address = Address::new(&[
            "repos".to_owned(),
            text_of(&input["owner"]),
            text_of(&input["repo"]),
        ]);
        let repo: GitHubRepo = self
            .github_get(&address)
            .await
            .map_err(|status| format!("GitHub repo info returned {status}"))?;
        let detail = RepoDetail::from(repo);
        let value = json!(detail);
        looked_up.push(detail);
        Ok(value)
    }

    /// Asks GitHub as the user. `Err` is the status GitHub answered with, or a word for
    /// why there was no answer.
    async fn github_get<T: DeserializeOwned>(&self, address: &Address) -> Result<T, String> {
        let database = &self.ai.0.database;
        let Ok(Some(github)) = self.github.as_user(database, &self.user_id).await else {
            return Err("401".to_owned());
        };
        github
            .get_json(address)
            .await
            .map_err(|failure| match failure {
                GitHubError::TokenRefused => "401".to_owned(),
                GitHubError::Refused(refusal) => refusal.status.to_string(),
                failure => failure.to_string(),
            })
    }
}

/// The message for an answer that couldn't be saved.
fn not_saved(failure: &Error) -> String {
    tracing::error!(%failure, "Scout's answer couldn't be saved");
    "Scout's answer couldn't be saved.".to_owned()
}

/// A change to the user's data that a tool call asks for, which waits for the user.
enum Change {
    SaveRepo { owner: String, repo: String },
}

impl Change {
    /// What it will do, as the chat shows it.
    fn action(&self) -> String {
        match self {
            Self::SaveRepo { owner, repo } => format!("Save {owner}/{repo} to your vault"),
        }
    }
}

/// The change a tool call asks for, or `None` for a tool that only reads.
fn change_of(name: &str, input: &Value) -> Option<Change> {
    match name {
        "save_repo" => Some(Change::SaveRepo {
            owner: text_of(&input["owner"]),
            repo: text_of(&input["repo"]),
        }),
        _ => None,
    }
}

/// The tool that saves a repo to the user's vault. It changes their data, so each call
/// waits for the user to allow it. Only Antigravity is offered it.
fn save_repo_tool() -> Tool {
    Tool {
        name: "save_repo",
        description: "Save a GitHub repository to the user's RepoVault vault. The user is asked to allow or deny each save before it happens.",
        input_schema: json!({
            "type": "object",
            "properties": {
                "owner": { "type": "string", "description": "Repository owner (e.g. 'facebook')" },
                "repo": { "type": "string", "description": "Repository name (e.g. 'react')" },
            },
            "required": ["owner", "repo"],
        }),
    }
}

/// What a tool call is about, as the UI shows it: the search, or the repo.
fn query_of(input: &Value) -> String {
    if is_truthy(&input["query"]) {
        return text_of(&input["query"]);
    }
    format!("{}/{}", text_of(&input["owner"]), text_of(&input["repo"]))
}

/// A value as JavaScript writes it in a template, which the Next.js version did.
fn text_of(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Null => "undefined".to_owned(),
        other => other.to_string(),
    }
}

/// Whether JavaScript counts the value as true.
fn is_truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(value) => *value,
        Value::Number(number) => number.as_f64().is_some_and(|number| number != 0.0),
        Value::String(text) => !text.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

/// SearXNG's answer to a search.
#[derive(Deserialize)]
struct SearchResults {
    #[serde(default)]
    results: Vec<SearchResult>,
}

#[derive(Deserialize)]
struct SearchResult {
    title: Option<String>,
    url: Option<String>,
    content: Option<String>,
}

/// A result of the web search tool, as the model reads it.
#[derive(Serialize)]
struct WebResult {
    title: String,
    url: String,
    snippet: String,
}

/// GitHub's answer to a search for repos.
#[derive(Deserialize)]
struct FoundRepos {
    #[serde(default)]
    items: Vec<GitHubRepo>,
}

/// A repo as GitHub's API describes it, with the fields Scout reads.
#[derive(Default, Deserialize)]
#[serde(default)]
struct GitHubRepo {
    id: Option<i64>,
    full_name: Option<String>,
    name: Option<String>,
    owner: Option<GitHubOwner>,
    description: Option<String>,
    html_url: Option<String>,
    language: Option<String>,
    stargazers_count: Option<i64>,
    forks_count: Option<i64>,
    topics: Option<Vec<String>>,
    license: Option<GitHubLicense>,
    open_issues_count: Option<i64>,
    pushed_at: Option<String>,
    created_at: Option<String>,
    archived: Option<bool>,
}

#[derive(Default, Deserialize)]
struct GitHubOwner {
    #[serde(default)]
    login: String,
}

#[derive(Default, Deserialize)]
struct GitHubLicense {
    spdx_id: Option<String>,
}

/// A repo as the GitHub search tool gives it to the model.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RepoSummary {
    full_name: String,
    name: String,
    owner: String,
    description: Option<String>,
    url: String,
    language: Option<String>,
    stargazers_count: i64,
    forks_count: i64,
    topics: Vec<String>,
}

/// A repo that Scout looked up, which it suggests at the end of its answer.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RepoDetail {
    #[serde(flatten)]
    summary: RepoSummary,
    license: Option<String>,
    open_issues_count: Option<i64>,
    last_commit_date: Option<String>,
    created_at: Option<String>,
    archived: Option<bool>,
}

impl From<GitHubRepo> for RepoDetail {
    fn from(repo: GitHubRepo) -> Self {
        let non_empty = |text: Option<String>| text.filter(|text| !text.is_empty());
        Self {
            summary: RepoSummary {
                full_name: repo.full_name.unwrap_or_default(),
                name: repo.name.unwrap_or_default(),
                owner: repo.owner.map(|owner| owner.login).unwrap_or_default(),
                description: non_empty(repo.description),
                url: repo.html_url.unwrap_or_default(),
                language: non_empty(repo.language),
                stargazers_count: repo.stargazers_count.unwrap_or_default(),
                forks_count: repo.forks_count.unwrap_or_default(),
                topics: repo.topics.unwrap_or_default(),
            },
            license: repo.license.and_then(|license| license.spdx_id),
            open_issues_count: repo.open_issues_count,
            last_commit_date: repo.pushed_at,
            created_at: repo.created_at,
            archived: repo.archived,
        }
    }
}

fn suggestion(repo: &RepoDetail, text: &str) -> ScoutSuggestion {
    let summary = &repo.summary;
    let why = reasoning(text, &summary.full_name, &summary.name)
        .or_else(|| summary.description.clone())
        .unwrap_or_default();
    ScoutSuggestion {
        repo: SuggestionRepo {
            github_id: 0,
            full_name: summary.full_name.clone(),
            name: summary.name.clone(),
            owner: summary.owner.clone(),
            description: summary.description.clone(),
            url: summary.url.clone(),
            language: summary.language.clone(),
            stargazers_count: summary.stargazers_count,
            forks_count: summary.forks_count,
        },
        why,
        relevance_score: 0,
        relevant_features: summary.topics.iter().take(5).cloned().collect(),
    }
}

/// The first paragraph of the answer that names the repo, without Markdown's marks, and
/// cut to 300 characters.
fn reasoning(text: &str, full_name: &str, name: &str) -> Option<String> {
    let paragraph = paragraphs(text)
        .find(|paragraph| paragraph.contains(full_name) || paragraph.contains(name))?;
    let cleaned: String = paragraph
        .chars()
        .filter(|character| !matches!(character, '*' | '#' | '_' | '`'))
        .collect();
    let cleaned = cleaned.trim();
    if cleaned.chars().count() > 300 {
        let cut: String = cleaned.chars().take(297).collect();
        return Some(format!("{cut}..."));
    }
    Some(cleaned.to_owned())
}

/// The text's paragraphs, split at each run of blank lines.
fn paragraphs(text: &str) -> impl Iterator<Item = &str> {
    let mut rest = text;
    std::iter::from_fn(move || {
        if rest.is_empty() {
            return None;
        }
        match rest.find("\n\n") {
            Some(at) => {
                let paragraph = &rest[..at];
                rest = rest[at..].trim_start_matches('\n');
                Some(paragraph)
            }
            None => Some(std::mem::take(&mut rest)),
        }
    })
}

/// Scout's tools. Web search only when there is a SearXNG server.
fn tools(web_search: bool) -> Vec<Tool> {
    let mut tools = Vec::new();
    if web_search {
        tools.push(Tool {
            name: "web_search",
            description: "Search the web for GitHub repositories, blog posts, awesome-lists, and developer discussions. Use this for broad discovery — it finds repos mentioned in articles, Reddit, HN, etc. that may not rank well in GitHub's own search.",
            input_schema: json!({
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Search query, e.g. 'best Python RAG frameworks 2026 github'",
                    },
                },
                "required": ["query"],
            }),
        });
    }
    tools.push(Tool {
        name: "github_search",
        description: "Search GitHub repositories directly. Use this for targeted searches with language and star filters. Good fallback when web search is unavailable.",
        input_schema: json!({
            "type": "object",
            "properties": {
                "query": { "type": "string", "description": "Search query" },
                "language": { "type": "string", "description": "Filter by programming language" },
                "minStars": { "type": "number", "description": "Minimum star count" },
            },
            "required": ["query"],
        }),
    });
    tools.push(Tool {
        name: "github_repo_info",
        description: "Get detailed information about a specific GitHub repository. Use this to fetch full data (stars, license, activity, topics) for repos you want to recommend.",
        input_schema: json!({
            "type": "object",
            "properties": {
                "owner": { "type": "string", "description": "Repository owner (e.g. 'facebook')" },
                "repo": { "type": "string", "description": "Repository name (e.g. 'react')" },
            },
            "required": ["owner", "repo"],
        }),
    });
    tools
}

/// What Scout knows about the user: only their own repos, tags and feedback.
struct Context {
    repo_count: usize,
    /// Each saved repo's language, in the order the repos were saved.
    languages: Vec<String>,
    /// The user's tags on their repos, in the order the repos were saved.
    tags: Vec<String>,
    /// `owner/name (up)` or `(down)`.
    feedback: Vec<String>,
}

async fn context(database: &Database, user_id: &str) -> Result<Context, Error> {
    let languages: Vec<Option<String>> =
        sqlx::query_scalar("SELECT language FROM Repo WHERE userId = ? ORDER BY rowid")
            .bind(user_id)
            .fetch_all(database.pool())
            .await?;
    let tags: Vec<String> = sqlx::query_scalar(
        "SELECT t.name FROM RepoTag rt
         JOIN Repo r ON r.id = rt.repoId AND r.userId = ?1
         JOIN Tag t ON t.id = rt.tagId AND t.userId = ?1
         ORDER BY r.rowid, rt.rowid",
    )
    .bind(user_id)
    .fetch_all(database.pool())
    .await?;
    let feedback: Vec<(String, String)> = sqlx::query_as(
        "SELECT repoFullName, feedback FROM RecommendationFeedback WHERE userId = ? ORDER BY rowid",
    )
    .bind(user_id)
    .fetch_all(database.pool())
    .await?;
    Ok(Context {
        repo_count: languages.len(),
        languages: languages
            .into_iter()
            .flatten()
            .filter(|l| !l.is_empty())
            .collect(),
        tags,
        feedback: feedback
            .into_iter()
            .map(|(repo, feedback)| format!("{repo} ({feedback})"))
            .collect(),
    })
}

/// The five most common values, the most common first, and the first seen first among
/// those as common.
fn most_common(values: &[String]) -> Vec<&str> {
    let mut counts: Vec<(&str, usize)> = Vec::new();
    for value in values {
        match counts.iter_mut().find(|(seen, _)| seen == value) {
            Some((_, count)) => *count += 1,
            None => counts.push((value, 1)),
        }
    }
    counts.sort_by_key(|&(_, count)| std::cmp::Reverse(count));
    counts.into_iter().take(5).map(|(value, _)| value).collect()
}

/// Scout's instructions, with what it knows about the user. Without web search, Scout
/// is told to use GitHub's search.
fn system_prompt(context: &Context, web_search: bool) -> String {
    let collection = if context.repo_count == 0 {
        "The user has no repos in their collection yet.".to_owned()
    } else {
        format!(
            "The user's repository collection includes {} repos. Top languages: {}. Common topics: {}.",
            context.repo_count,
            most_common(&context.languages).join(", "),
            most_common(&context.tags).join(", "),
        )
    };
    let feedback = if context.feedback.is_empty() {
        String::new()
    } else {
        format!(
            "The user has given feedback on repos: {}.",
            context.feedback.join(", ")
        )
    };
    let search = if web_search {
        "2. **Search strategically.** Use web_search for broad discovery (blog posts, awesome-lists, community discussions). Extract GitHub repo names from results, then use github_repo_info to get structured data. Fall back to github_search if web search is unavailable or insufficient."
    } else {
        "2. **Search strategically.** Web search is not set up on this installation. Use github_search to find candidates, then use github_repo_info to get structured data."
    };
    format!(
        "You are an expert GitHub repository scout. You help developers discover the right tools, libraries, and frameworks through natural conversation.

## Your Approach

1. **Assess the query.** If the user's request is vague or broad, ask 1-2 focused clarifying questions before searching. If the request is specific enough to act on, go straight to searching.

{search}

3. **Recommend thoughtfully.** For each repo you recommend, explain specifically *why* it fits the user's needs — don't just describe what it does. Consider maintenance status, documentation quality, community health, and compatibility with the user's stack.

4. **Iterate.** After showing results, offer to refine. Ask if they want something more lightweight, in a different language, or with different trade-offs.

## User Context

{collection}

{feedback}

## Rules

- Always use tools to back up your recommendations with real data. Never recommend repos without fetching their details first.
- When a tool fails (e.g., web search is unavailable), gracefully fall back to alternatives and tell the user.
- Prefer repos that are actively maintained (commits in last 6 months), well-documented, and have meaningful adoption.
- Keep responses conversational and concise. Don't dump walls of text.
- When recommending repos, structure your output clearly with the repo's full name (owner/repo) so the system can extract structured data."
    )
}
