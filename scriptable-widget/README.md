# Notesino widgets for iPhone (Scriptable)

One script gives you three widgets for the Lock Screen and the Home Screen:

| Parameter | Shows |
|---|---|
| `today` (default) | the lesson in progress and when it ends, what is next, homework count, the next reminder |
| `reminders` | your upcoming reminders (repeating ones roll forward by themselves) and homework |
| `timetable` | only when this lesson ends and what is next |

Lock Screen sizes: rectangular, inline (the line above the clock) and the small circle (minutes left, homework count or reminders left today). Home Screen: small, medium and large.

## Set up
1. Install **Scriptable** (free) from the App Store.
2. In Scriptable tap **+**, paste `Notesino Timetable.js`, and name the script **Notesino**.
3. In Notesino open **Me** (or your avatar) → **Widgets** → **Copy widget code**. Run the script once in Scriptable and paste the code.
4. Long-press the Lock Screen → **Customize** → **Lock Screen** → tap the widget area → **Scriptable**. Add as many widgets as you like; tap each one and set **Script** = Notesino and **Parameter** = `today`, `reminders` or `timetable`.

The code contains a widget-only token, never your EduPage password. Signing out in Notesino turns it off. Widgets refresh about every 10 minutes (iOS decides the exact moment). An older code copied from the EduPage sheet still works, but only for the timetable.
