# Notesino Lock Screen widget (iPhone, Scriptable)

Shows today's current/next lesson on an iPhone Lock Screen (iOS 16+) or Home
Screen. It reads the timetable your Notesino relay keeps up to date in the
cloud, using a device token -- **no EduPage password is stored in the widget**.

iOS only allows Lock Screen widgets from a real app, so this uses the free
**Scriptable** app as the host (the Notesino web app itself can't create one).

## Setup (once)

1. Install **Scriptable** from the App Store.
2. In Scriptable tap **+**, paste the contents of `Notesino Timetable.js`, and
   name the script `Notesino Timetable`.
3. In Notesino: **Timetable -> menu -> EduPage account... -> Copy widget code**
   (you must be connected to EduPage there).
4. In Scriptable press **play** on the script and paste the code when asked.
5. Lock Screen -> **Customize** -> tap a widget slot -> **Scriptable** -> pick
   the rectangular widget -> choose the script `Notesino Timetable`.

## Notes

- iOS decides when to refresh Lock Screen widgets (about every 15 minutes at
  best); it never updates second by second.
- Lock Screen widgets use one system tint, so the colors only show on a Home
  Screen widget.
- To switch accounts or re-pair, run the script in Scriptable and choose
  "Paste new code". Disconnecting the device in Notesino makes the widget show
  an error until you do.
- Android has no true lock-screen widgets; the Notesino Android app provides a
  home-screen widget instead (see `android/README.md`).
