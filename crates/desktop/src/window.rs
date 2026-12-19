//! The main window.

use std::{
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Runtime, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, Window, WindowEvent,
    webview::{DownloadEvent, NewWindowResponse},
    window::Monitor,
};

use crate::{
    Bounds, Destination, Downloads, WindowMemory,
    links::{app_url, is_from_app, open_outside},
    show_error,
};

/// The window that `capabilities/main.json` is about.
const LABEL: &str = "main";

/// Opens the window where it was when it was last used. It can show only the app's pages.
pub fn open<R: Runtime>(app: &AppHandle<R>, data_dir: &Path) -> tauri::Result<()> {
    let handle = app.clone();
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::CustomProtocol(app_url()))
        .title("RepoVault")
        .data_directory(data_dir.to_owned())
        .inner_size(1280.0, 800.0)
        .prevent_overflow()
        .center()
        .visible(false)
        .on_navigation(|url| {
            let stays = Destination::of(url) == Destination::App;
            if !stays {
                open_outside(url.clone());
            }
            stays
        })
        // There is only one window. A link of the app that asks for another opens here.
        .on_new_window(move |url, _| {
            match (Destination::of(&url), handle.get_webview_window(LABEL)) {
                (Destination::App, Some(window)) => {
                    if let Err(error) = window.navigate(url) {
                        tracing::error!(%error, "A page couldn't be opened");
                    }
                }
                _ => open_outside(url),
            }
            NewWindowResponse::Deny
        })
        .on_download(|webview, event| download(&webview.state::<Downloads>(), event))
        .build()?;

    let last = WindowMemory::read(data_dir);
    if let Some(last) = last {
        restore(&window, last.bounds)?;
    }
    // Before maximising, which changes the bounds. No event reports what happens to the
    // window until the app runs.
    let opened = WindowMemory {
        bounds: bounds(&window.as_ref().window())?,
        maximised: last.is_some_and(|last| last.maximised),
    };
    if opened.maximised {
        window.maximize()?;
    }
    remember(&window, opened, data_dir.to_owned());
    window.show()?;
    window.set_focus()
}

/// Whether the window is in focus and whether it is minimised, or `None` if it isn't
/// open. A window that can't say counts as not in focus.
pub fn state<R: Runtime>(app: &AppHandle<R>) -> Option<crate::WindowState> {
    let window = app.get_webview_window(LABEL)?;
    Some(crate::WindowState {
        focused: window.is_focused().unwrap_or(false),
        minimised: window.is_minimized().unwrap_or(false),
    })
}

/// Shows the window to a user who started the app again.
pub fn bring_to_front<R: Runtime>(app: &AppHandle<R>) {
    // There is none yet if the app is still starting.
    if let Some(window) = app.get_webview_window(LABEL) {
        let shown = window.unminimize().and_then(|()| window.set_focus());
        if let Err(error) = shown {
            tracing::error!(%error, "The window couldn't be brought to the front");
        }
    }
}

fn restore<R: Runtime>(window: &WebviewWindow<R>, last: Bounds) -> tauri::Result<()> {
    let Some(main) = window.primary_monitor()? else {
        return Ok(());
    };
    let screens: Vec<_> = window.available_monitors()?.iter().map(work_area).collect();
    let bounds = last.on_screen(work_area(&main), &screens);

    // First the position, because the size of the frame depends on the screen.
    window.set_position(PhysicalPosition::new(bounds.x, bounds.y))?;
    let (outer, inner) = (window.outer_size()?, window.inner_size()?);
    window.set_size(PhysicalSize::new(
        (bounds.width + inner.width).saturating_sub(outer.width),
        (bounds.height + inner.height).saturating_sub(outer.height),
    ))
}

fn work_area(screen: &Monitor) -> Bounds {
    let area = screen.work_area();
    Bounds {
        x: area.position.x,
        y: area.position.y,
        width: area.size.width,
        height: area.size.height,
    }
}

/// Follows the window, and saves how it is when it closes or the user leaves it. Windows
/// can end the app without closing the window.
fn remember<R: Runtime>(window: &WebviewWindow<R>, opened: WindowMemory, data_dir: PathBuf) {
    let followed = window.as_ref().window();
    // The second is the last one saved.
    let state = Mutex::new((opened, None));
    window.on_window_event(move |event| {
        let mut state = state.lock().unwrap_or_else(PoisonError::into_inner);
        let (current, saved) = &mut *state;
        match event {
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                let resized = matches!(event, WindowEvent::Resized(_));
                match updated_memory(&followed, *current, resized) {
                    Ok(now) => *current = now,
                    Err(error) => tracing::warn!(%error, "The window can't be followed"),
                }
            }
            WindowEvent::Focused(false) | WindowEvent::CloseRequested { .. }
                if *saved != Some(*current) =>
            {
                match current.write(&data_dir) {
                    Ok(()) => *saved = Some(*current),
                    Err(error) => tracing::warn!(%error, "The window can't be remembered"),
                }
            }
            _ => {}
        }
    });
}

/// A minimised window is remembered as it was before, and a maximised one keeps the bounds
/// it had, so that it can go back to them.
///
/// A window that is being maximised first reports that it moved, and only then that it was
/// resized and is maximised. So when it moved and has another size too, this waits.
fn updated_memory<R: Runtime>(
    window: &Window<R>,
    before: WindowMemory,
    resized: bool,
) -> tauri::Result<WindowMemory> {
    if window.is_minimized()? || window.is_fullscreen()? {
        return Ok(before);
    }
    if window.is_maximized()? {
        return Ok(WindowMemory {
            maximised: true,
            ..before
        });
    }
    let bounds = bounds(window)?;
    let same_size = (before.bounds.width, before.bounds.height) == (bounds.width, bounds.height);
    if !resized && !same_size {
        return Ok(before);
    }
    Ok(WindowMemory {
        bounds,
        maximised: false,
    })
}

fn bounds<R: Runtime>(window: &Window<R>) -> tauri::Result<Bounds> {
    let (position, size) = (window.outer_position()?, window.outer_size()?);
    Ok(Bounds {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
    })
}

/// Saves what a page offers as a file in the Downloads folder, instead of showing
/// WebView2's own download window. Returns whether the download goes on.
fn download(downloads: &Downloads, event: DownloadEvent<'_>) -> bool {
    const NOT_SAVED: &str = "The file couldn't be saved";
    match event {
        DownloadEvent::Requested { url, destination } => {
            if !is_from_app(&url) {
                tracing::warn!(scheme = url.scheme(), "A download was blocked");
                return false;
            }
            let name = destination.file_name().unwrap_or_default();
            match downloads.start(&url, &name.to_string_lossy()) {
                Ok(path) => *destination = path,
                Err(error) => {
                    show_error(format!("{NOT_SAVED}: {error}."));
                    return false;
                }
            }
        }
        DownloadEvent::Finished { url, success, .. } => {
            let failed = downloads.finish(&url, success);
            if failed {
                show_error(format!("{NOT_SAVED}."));
            }
        }
        _ => {}
    }
    true
}
