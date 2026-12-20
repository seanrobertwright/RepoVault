//! Scout's answers in the desktop app, which arrive through a Tauri `Channel` instead of
//! server-sent events. The same chat gives the same events, in the same order, as on the
//! web. A fake server on this computer stands in for the provider and GitHub.

mod common;

use std::{
    fs,
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Method, Request, StatusCode},
};
use repovault_core::{
    Ai, AiConfig, DataDir, Database, FieldKey, GitHubUser, MasterKey, github::GitHub,
    security::Scans,
};
use repovault_desktop::{Scout, SessionCookie};
use repovault_server::{Build, SESSION_COOKIE, ScoutReplies, Ui};
use serde_json::{Value, json};
use tauri::{
    Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    async_runtime::block_on,
    ipc::InvokeResponseBody,
    test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder},
    webview::InvokeRequest,
};
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::Notify,
};
use tower::ServiceExt;

/// The fake server for the provider and GitHub. `llm.example` answers after one look at
/// acme/alpha, `broken.example` stops part-way with an error, and `stall.example` sends
/// one piece of text and then waits until the request is closed.
#[derive(Clone, Default)]
struct Fake {
    /// Told when a request to `stall.example` is closed by the app.
    closed: Arc<Notify>,
}

impl Fake {
    async fn start() -> (Self, Url) {
        let fake = Self::default();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        let serving = fake.clone();
        tokio::spawn(async move {
            loop {
                let (socket, _) = listener.accept().await.unwrap();
                tokio::spawn(serving.clone().answer(socket));
            }
        });
        (fake, address.parse().unwrap())
    }

    async fn answer(self, mut socket: TcpStream) {
        let (address, body) = read_request(&mut socket).await;
        let streaming =
            "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\nconnection: close\r\n\r\n";
        if address.starts_with("stall.example/") {
            socket.write_all(streaming.as_bytes()).await.unwrap();
            let first =
                openai_event(&json!({ "choices": [{ "delta": { "content": "Thinking" } }] }));
            socket.write_all(first.as_bytes()).await.unwrap();
            socket.flush().await.unwrap();
            let mut rest = [0; 1024];
            // Reads until the app closes the request.
            while socket.read(&mut rest).await.is_ok_and(|read| read > 0) {}
            self.closed.notify_one();
            return;
        }
        let (content_type, reply) = if address.starts_with("broken.example/") {
            let reply = openai_event(&json!({ "choices": [{ "delta": { "content": "Try " } }] }))
                + &openai_event(&json!({ "choices": [{ "delta": { "content": "acme" } }] }))
                + &openai_event(&json!({ "error": { "message": "Overloaded" } }));
            ("text/event-stream", reply)
        } else if address.ends_with("/chat/completions") {
            ("text/event-stream", openai_reply(&body))
        } else if address == "api.github.com/repos/acme/alpha" {
            ("application/json", ALPHA.to_owned())
        } else {
            let head = "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
            socket.write_all(head.as_bytes()).await.unwrap();
            return;
        };
        let head = format!(
            "HTTP/1.1 200 OK\r\ncontent-type: {content_type}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
            reply.len()
        );
        socket.write_all(head.as_bytes()).await.unwrap();
        socket.write_all(reply.as_bytes()).await.unwrap();
        socket.flush().await.unwrap();
    }
}

/// The address of a request, without the fake's own, and its body.
async fn read_request(socket: &mut TcpStream) -> (String, String) {
    let mut bytes = Vec::new();
    let mut buffer = [0; 4096];
    let end = loop {
        let read = socket.read(&mut buffer).await.unwrap();
        bytes.extend_from_slice(&buffer[..read]);
        if let Some(end) = bytes.windows(4).position(|window| window == b"\r\n\r\n") {
            break end;
        }
    };
    let head = String::from_utf8_lossy(&bytes[..end]).into_owned();
    let length: usize = head
        .lines()
        .find_map(|line| {
            let (field, value) = line.split_once(':')?;
            field
                .eq_ignore_ascii_case("content-length")
                .then(|| value.trim().parse().ok())?
        })
        .unwrap_or_default();
    while bytes.len() < end + 4 + length {
        let read = socket.read(&mut buffer).await.unwrap();
        bytes.extend_from_slice(&buffer[..read]);
    }
    let path = head.split_whitespace().nth(1).unwrap_or_default();
    let body = String::from_utf8_lossy(&bytes[end + 4..end + 4 + length]).into_owned();
    (path.trim_start_matches('/').to_owned(), body)
}

const ALPHA: &str = r#"{"full_name":"acme/alpha","name":"alpha","owner":{"login":"acme"},
"description":"A Rust parser","html_url":"https://github.com/acme/alpha","language":"Rust",
"stargazers_count":12,"forks_count":3,"topics":["parser"],"license":{"spdx_id":"MIT"},
"open_issues_count":2,"pushed_at":"2026-01-02T09:00:00Z","created_at":"2025-01-01T09:00:00Z",
"archived":false}"#;

fn openai_event(data: &Value) -> String {
    format!("data: {data}\n\n")
}

/// Asks for a look at acme/alpha first, and suggests it once the tool has answered.
fn openai_reply(request: &str) -> String {
    if request.contains(r#""role":"tool""#) {
        openai_event(&json!({ "choices": [{ "delta": { "content": "Try " } }] }))
            + &openai_event(&json!({ "choices": [{ "delta": { "content": "acme/alpha." } }] }))
            + &openai_event(
                &json!({ "choices": [], "usage": { "prompt_tokens": 5, "completion_tokens": 6 } }),
            )
            + "data: [DONE]\n\n"
    } else {
        openai_event(&json!({ "choices": [{ "delta": { "tool_calls": [
            { "index": 0, "id": "call_1", "function": { "name": "github_repo_info", "arguments": "{\"owner\":\"acme\",\"repo\":\"alpha\"}" } }
        ] } }] }))
            + "data: [DONE]\n\n"
    }
}

/// The session cookie that the window has, as the test sets it.
#[derive(Default)]
struct Cookie(Mutex<Option<String>>);

impl SessionCookie for Cookie {
    fn read(&self, _webview: &str) -> Option<String> {
        self.0.lock().unwrap().clone()
    }
}

/// One message that the app sent through a channel: the channel, and the message's
/// number and body.
type Sent = (u32, usize, Value);

struct App {
    app: tauri::App<MockRuntime>,
    router: Router,
    fake: Fake,
    session: String,
    cookie: Arc<Cookie>,
    sent: Arc<Mutex<Vec<Sent>>>,
    _folder: TempDir,
}

/// The desktop app for Ada, signed in, with the provider at `provider`, and the web's
/// API on the same database.
fn app(provider: &str) -> App {
    let sent: Arc<Mutex<Vec<Sent>>> = Arc::default();
    let recorded = sent.clone();
    let builder = mock_builder().channel_interceptor(move |_, channel, index, body| {
        let body = match body {
            InvokeResponseBody::Json(json) => serde_json::from_str(json).unwrap(),
            InvokeResponseBody::Raw(_) => Value::Null,
        };
        recorded.lock().unwrap().push((channel.0, index, body));
        true
    });
    let app = repovault_desktop::configure(builder)
        .build(repovault_desktop::context())
        .unwrap();
    let folder = tempfile::tempdir().unwrap();
    let (fake, router, replies, session) = block_on(async {
        let (fake, upstream) = Fake::start().await;
        let ui = folder.path().join("ui");
        fs::create_dir_all(&ui).unwrap();
        fs::write(ui.join("index.html"), "<!doctype html>").unwrap();
        let database = Database::open(
            DataDir::open(&folder.path().join("data")).unwrap(),
            common::field_key(),
        )
        .await
        .unwrap();
        let user = GitHubUser {
            id: 101,
            login: "ada".to_owned(),
            name: None,
            email: None,
            avatar_url: None,
        };
        let user_id = database
            .sign_in_with_github(&user, &"token-ada".to_owned().into(), "repo")
            .await
            .unwrap()
            .unwrap();
        let (session, _) = database.start_session(&user_id).await.unwrap().unwrap();
        let ai = Ai::new(
            database.clone(),
            FieldKey::new(&MasterKey::generate()),
            AiConfig {
                upstream: Some(upstream.clone()),
                ..AiConfig::default()
            },
        );
        let router = repovault_server::router(
            database.clone(),
            ai.clone(),
            Ui::open(&ui).unwrap(),
            Build::Web,
            None,
            None,
            GitHub::new(Some(upstream.clone())),
            Scans::start(database.clone(), GitHub::new(Some(upstream.clone())))
                .await
                .unwrap(),
        );
        let replies = ScoutReplies::new(database, ai, GitHub::new(Some(upstream)));
        (fake, router, replies, session.expose().to_owned())
    });
    let cookie = Arc::new(Cookie::default());
    app.manage(Scout::new(replies, cookie.clone()));
    let app = App {
        app,
        router,
        fake,
        session,
        cookie,
        sent,
        _folder: folder,
    };
    let settings = json!({ "provider": "openai-compat", "apiKey": "k", "endpointUrl": format!("https://{provider}/v1") });
    let (status, answer) = app.send(Method::PUT, "/api/settings/ai", Some(settings));
    assert_eq!(status, StatusCode::OK, "{answer}");
    app
}

const PAGE: &str = "http://app.localhost/scout";

fn question() -> Value {
    json!({ "content": "Is there a Rust parser?" })
}

impl App {
    fn window(&self) -> WebviewWindow<MockRuntime> {
        if let Some(window) = self.app.get_webview_window("main") {
            return window;
        }
        let address = WebviewUrl::CustomProtocol(PAGE.parse().unwrap());
        WebviewWindowBuilder::new(&self.app, "main", address)
            .build()
            .unwrap()
    }

    fn sign_in(&self) {
        *self.cookie.0.lock().unwrap() = Some(self.session.clone());
    }

    /// A request to the web's API, with Ada's cookie when `signed_in`.
    fn request(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
        signed_in: bool,
    ) -> axum::response::Response {
        let mut request = Request::builder().method(method).uri(path);
        if signed_in {
            request = request.header("cookie", format!("{SESSION_COOKIE}={}", self.session));
        }
        let request = request
            .body(body.map_or_else(Body::empty, |body| Body::from(body.to_string())))
            .unwrap();
        block_on(self.router.clone().oneshot(request)).unwrap()
    }

    fn send(&self, method: Method, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        answer(self.request(method, path, body, true))
    }

    /// A new chat of Ada's.
    fn chat(&self) -> String {
        let (status, chat) = self.send(Method::POST, "/api/chat", Some(json!({})));
        assert_eq!(status, StatusCode::CREATED);
        chat["id"].as_str().unwrap().to_owned()
    }

    fn messages(&self, chat: &str) -> Vec<Value> {
        let chat = self.send(Method::GET, &format!("/api/chat/{chat}"), None).1;
        chat["messages"].as_array().unwrap().clone()
    }

    /// Asks Scout in the chat on the web, and returns its events, each as `{event, data}`.
    fn ask_on_the_web(&self, chat: &str) -> Vec<Value> {
        let path = format!("/api/chat/{chat}/messages/stream");
        let response = self.request(Method::POST, &path, Some(question()), true);
        assert_eq!(response.status(), StatusCode::OK);
        let bytes = block_on(to_bytes(response.into_body(), usize::MAX)).unwrap();
        server_sent(std::str::from_utf8(&bytes).unwrap())
    }

    /// Asks Scout in the chat through the app's command, with the channel numbered
    /// `channel`. Returns what the command answered, and the events in the order of their
    /// numbers.
    fn ask_on_desktop(&self, chat: &str, channel: u32) -> (Result<Value, Value>, Vec<Value>) {
        let answered = stream(&self.window(), chat, channel);
        (answered, self.events(channel))
    }

    /// The events sent through the channel so far, in the order of their numbers.
    fn events(&self, channel: u32) -> Vec<Value> {
        let mut sent: Vec<_> = self
            .sent
            .lock()
            .unwrap()
            .iter()
            .filter(|(to, _, _)| *to == channel)
            .map(|(_, index, body)| (*index, body.clone()))
            .collect();
        sent.sort_by_key(|(index, _)| *index);
        sent.into_iter().map(|(_, body)| body).collect()
    }
}

/// Asks Scout in the chat through the app's command, with the channel numbered `channel`.
/// Returns what the command answered once the answer has ended.
fn stream(window: &WebviewWindow<MockRuntime>, chat: &str, channel: u32) -> Result<Value, Value> {
    let arguments = json!({
        "chatId": chat,
        "question": question(),
        "events": format!("__CHANNEL__:{channel}"),
    });
    call(window, "stream_scout_reply", arguments)
}

fn answer(response: axum::response::Response) -> (StatusCode, Value) {
    let status = response.status();
    let bytes = block_on(to_bytes(response.into_body(), usize::MAX)).unwrap();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

fn call(
    window: &WebviewWindow<MockRuntime>,
    command: &str,
    arguments: Value,
) -> Result<Value, Value> {
    let request = InvokeRequest {
        cmd: command.into(),
        callback: tauri::ipc::CallbackFn(0),
        error: tauri::ipc::CallbackFn(1),
        url: PAGE.parse().unwrap(),
        body: arguments.into(),
        headers: Default::default(),
        invoke_key: INVOKE_KEY.to_owned(),
    };
    get_ipc_response(window, request).map(|body| body.deserialize().unwrap())
}

/// Each server-sent event as `{event, data}`, as the web's transport reads it.
fn server_sent(text: &str) -> Vec<Value> {
    text.split("\n\n")
        .filter(|block| !block.trim().is_empty())
        .map(|block| {
            let field = |name: &str| {
                block
                    .lines()
                    .find_map(|line| line.strip_prefix(&format!("{name}: ")))
                    .unwrap_or_default()
                    .to_owned()
            };
            json!({ "event": field("event"), "data": serde_json::from_str::<Value>(&field("data")).unwrap() })
        })
        .collect()
}

#[test]
fn a_signed_out_call_gets_the_same_error_as_on_the_web() {
    let app = app("llm.example");
    let chat = app.chat();

    let path = format!("/api/chat/{chat}/messages/stream");
    let (status, web) = answer(app.request(Method::POST, &path, Some(question()), false));
    let (desktop, events) = app.ask_on_desktop(&chat, 7);

    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(desktop, Err(web));
    assert!(events.is_empty());
    assert!(app.messages(&chat).is_empty(), "the question isn't saved");
}

/// The events with the saved message's ID left out, which differs between two answers.
fn without_message_ids(mut events: Vec<Value>) -> Vec<Value> {
    for event in &mut events {
        if let Some(id) = event["data"].get_mut("messageId") {
            *id = json!("the answer's ID");
        }
    }
    events
}

#[test]
fn the_same_chat_gives_the_same_events_in_the_same_order_as_on_the_web() {
    let app = app("llm.example");
    app.sign_in();
    let (on_the_web, on_desktop) = (app.chat(), app.chat());

    let web = app.ask_on_the_web(&on_the_web);
    let (answered, desktop) = app.ask_on_desktop(&on_desktop, 7);

    assert_eq!(answered, Ok(Value::Null));
    let kinds: Vec<_> = web.iter().map(|event| event["event"].clone()).collect();
    assert_eq!(kinds, ["tool_call", "text", "text", "repos", "done"]);
    assert_eq!(
        without_message_ids(desktop.clone()),
        without_message_ids(web)
    );
    let saved = app.messages(&on_desktop);
    assert_eq!(saved.len(), 2);
    assert_eq!(saved[1]["content"], "Try acme/alpha.");
    assert_eq!(desktop[4]["data"]["messageId"], saved[1]["id"]);
}

#[test]
fn an_error_part_way_reaches_the_window_as_it_reaches_the_web() {
    let app = app("broken.example");
    app.sign_in();
    let (on_the_web, on_desktop) = (app.chat(), app.chat());

    let web = app.ask_on_the_web(&on_the_web);
    let (answered, desktop) = app.ask_on_desktop(&on_desktop, 7);

    assert_eq!(answered, Ok(Value::Null));
    assert_eq!(
        web,
        [
            json!({ "event": "text", "data": { "content": "Try " } }),
            json!({ "event": "text", "data": { "content": "acme" } }),
            json!({ "event": "error", "data": { "message": "The AI provider stopped: Overloaded" } }),
        ]
    );
    assert_eq!(desktop, web);
    assert_eq!(
        app.messages(&on_desktop).len(),
        1,
        "only the question is saved"
    );
}

/// Waits until the channel has sent something, for at most five seconds.
fn until_sent(app: &App, channel: u32) {
    for _ in 0..100 {
        if !app.events(channel).is_empty() {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    panic!("nothing was sent within five seconds");
}

/// Waits until the fake says that the app closed its request to the provider.
fn until_closed(closed: impl Future<Output = ()>) {
    block_on(async { tokio::time::timeout(Duration::from_secs(5), closed).await })
        .expect("the request to the provider is closed");
}

#[test]
fn cancelling_stops_the_request_to_the_provider() {
    let app = app("stall.example");
    app.sign_in();
    let chat = app.chat();
    let closed = app.fake.closed.notified();

    let streaming = std::thread::spawn({
        let (window, chat) = (app.window(), chat.clone());
        move || stream(&window, &chat, 7)
    });
    until_sent(&app, 7);
    assert_eq!(
        app.events(7),
        [json!({ "event": "text", "data": { "content": "Thinking" } })]
    );
    let cancelled = call(&app.window(), "cancel_scout_reply", json!({ "reply": 7 }));

    assert_eq!(cancelled, Ok(Value::Null));
    until_closed(closed);
    assert_eq!(streaming.join().unwrap(), Ok(Value::Null));
    assert_eq!(app.events(7).len(), 1, "nothing more arrives");
    assert_eq!(app.messages(&chat).len(), 1, "no answer is saved");
}

/// The window's hooks for a page that goes away, by loading another page or closing the
/// window, call `stop_all`. Tauri's mock runtime reports neither, so this calls it as they
/// do.
#[test]
fn a_page_that_goes_away_stops_its_requests_to_the_provider() {
    let app = app("stall.example");
    app.sign_in();
    let chat = app.chat();
    let closed = app.fake.closed.notified();

    let streaming = std::thread::spawn({
        let (window, chat) = (app.window(), chat.clone());
        move || stream(&window, &chat, 7)
    });
    until_sent(&app, 7);
    app.app.state::<Scout>().stop_all("other");
    std::thread::sleep(Duration::from_millis(200));
    assert!(!streaming.is_finished(), "another window's answers go on");
    app.app.state::<Scout>().stop_all("main");

    until_closed(closed);
    assert_eq!(streaming.join().unwrap(), Ok(Value::Null));
    assert_eq!(app.messages(&chat).len(), 1, "no answer is saved");
}

#[test]
fn only_the_main_window_can_ask_scout_or_cancel() {
    let app = app("llm.example");
    app.sign_in();
    let chat = app.chat();
    let address = WebviewUrl::CustomProtocol(PAGE.parse().unwrap());
    let other = WebviewWindowBuilder::new(&app.app, "other", address)
        .build()
        .unwrap();

    for (command, arguments) in [
        (
            "stream_scout_reply",
            json!({ "chatId": chat, "question": question(), "events": "__CHANNEL__:7" }),
        ),
        ("cancel_scout_reply", json!({ "reply": 7 })),
        (
            "answer_scout_approval",
            json!({ "chatId": chat, "approval": "a", "allow": true }),
        ),
    ] {
        let refused = call(&other, command, arguments).unwrap_err();
        assert!(
            refused
                .as_str()
                .is_some_and(|text| text.contains("not allowed")),
            "{command}: {refused}"
        );
    }
    assert!(app.messages(&chat).is_empty());
}

#[test]
fn an_approval_is_answered_from_the_main_window_only_while_scout_waits_for_it() {
    let app = app("llm.example");
    let chat = app.chat();
    let window = app.window();
    let arguments = json!({ "chatId": chat, "approval": "nothing-waits", "allow": true });

    // Signed out, it is refused as the web refuses a request without a session.
    let refused = call(&window, "answer_scout_approval", arguments.clone()).unwrap_err();
    assert_eq!(refused, json!({ "error": "Unauthorized" }));

    // Signed in, an approval that nothing waits for changes nothing.
    app.sign_in();
    let refused = call(&window, "answer_scout_approval", arguments).unwrap_err();
    assert_eq!(
        refused,
        json!({ "error": "Nothing waits for this approval" })
    );
}
