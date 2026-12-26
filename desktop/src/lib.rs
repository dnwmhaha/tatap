//! The desktop shell. It shows the same screens as the mobile app (the Expo web
//! build) and adds what only a computer has: a tray icon, a global shortcut,
//! notifications, and a keychain.

mod hand_off;
mod session;

use session::{Keychain, SessionFile};
use tauri::{
    AppHandle, Manager, State, WindowEvent,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;

const SHORTCUT: &str = "Alt+Shift+T";

type Session = SessionFile<Keychain>;

// Commands that wait on the keychain or another program are async, which keeps
// them off the thread that draws the window.

#[tauri::command(async)]
fn session_get(session: State<'_, Session>) -> Result<Option<String>, String> {
    session.get()
}

#[tauri::command(async)]
fn session_set(session: State<'_, Session>, value: String) -> Result<(), String> {
    session.set(&value)
}

#[tauri::command(async)]
fn session_remove(session: State<'_, Session>) -> Result<(), String> {
    session.remove()
}

#[tauri::command(async)]
fn open_hand_off(url: String) -> Result<(), String> {
    let url = hand_off::check(&url).ok_or("This kind of link is not allowed.")?;
    // Detached, because some Linux launchers run until the opened app is closed.
    open::that_detached(url.as_str()).map_err(|e| e.to_string())
}

/// Tells the user about a tap, unless they are already looking at taTap.
#[tauri::command]
fn notify_tap(app: AppHandle, sender: String, body: String) -> Result<(), String> {
    let in_front = app.get_webview_window("main").is_some_and(|w| w.is_focused().unwrap_or(false));
    if in_front {
        return Ok(());
    }
    // Linux notification servers read the body as markup.
    #[cfg(target_os = "linux")]
    let body = escape_markup(&body);
    app.notification().builder().title(sender).body(body).show().map_err(|e| e.to_string())
}

#[cfg(any(target_os = "linux", test))]
fn escape_markup(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

/// Some Linux desktops, such as stock GNOME, accept a tray icon but show it nowhere.
#[cfg(target_os = "linux")]
fn tray_is_visible() -> bool {
    let ask = || -> zbus::Result<bool> {
        zbus::blocking::Proxy::new(
            &zbus::blocking::Connection::session()?,
            "org.kde.StatusNotifierWatcher",
            "/StatusNotifierWatcher",
            "org.kde.StatusNotifierWatcher",
        )?
        .get_property("IsStatusNotifierHostRegistered")
    };
    ask().unwrap_or(false)
}

#[cfg(not(target_os = "linux"))]
fn tray_is_visible() -> bool {
    true
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle(app: &AppHandle) {
    match app.get_webview_window("main") {
        Some(window) if window.is_focused().unwrap_or(false) => {
            let _ = window.hide();
        }
        _ => show(app),
    }
}

fn add_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open taTap", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit taTap", true, None::<&str>)?;
    let mut tray = TrayIconBuilder::new()
        .tooltip("taTap")
        .menu(&Menu::with_items(app, &[&open, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

struct HasTray(bool);

pub fn run() {
    tauri::Builder::default()
        // Must come first, so that a second launch does nothing but show the first.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            session_get,
            session_set,
            session_remove,
            open_hand_off,
            notify_tap
        ])
        .setup(|app| {
            let service = app.config().identifier.clone();
            app.manage(SessionFile::new(&app.path().app_data_dir()?, Keychain { service }));

            // Neither is essential: some Linux desktops have no tray, and another
            // app may already own the shortcut.
            let tray = add_tray(app.handle());
            if let Err(error) = &tray {
                eprintln!("No tray icon: {error}");
            }
            app.manage(HasTray(tray.is_ok()));
            if let Err(error) = app.global_shortcut().register(SHORTCUT) {
                eprintln!("Shortcut {SHORTCUT} is not available: {error}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Keep listening for taps after the window is closed, but only if there is
            // a tray icon to bring it back or quit it.
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.state::<HasTray>().0
                && tray_is_visible()
            {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("taTap could not start")
        .run(|_app, _event| {
            // macOS: clicking the Dock icon reopens a hidden window.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                show(_app);
            }
        });
}

#[cfg(test)]
mod tests {
    #[test]
    fn notification_text_cannot_carry_markup() {
        assert_eq!(
            super::escape_markup("<a href=\"x\">Tom & J</a>"),
            "&lt;a href=\"x\"&gt;Tom &amp; J&lt;/a&gt;"
        );
    }
}
