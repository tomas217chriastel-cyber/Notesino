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
2. In Notesino open **Me → Account → Widgets** and tap **Copy widget script**. The copied script already holds your personal widget code.
3. In Scriptable tap **+**, paste, and name the script **Notesino**. Tap ▶ for a menu with previews.
4. Add a **Scriptable** widget (Home Screen: long-press → **+**; Lock Screen: long-press → **Customize**). Tap it, set **Script** = Notesino and a **Parameter**:

| Parameter | Shows |
|---|---|
| `timetable` | the whole week as coloured boxes (subject, room, teacher), week A/B picked automatically. Medium or large widget. On the Lock Screen: today's lessons |
| `timetable A`, `timetable B`, `timetable next` | always week A, week B, or next week |
| `day` | today's lessons as a list (tomorrow's after school) |
| `timeleft` | live countdown to the end of the lesson (or of the break) |
| `next` | the next lesson with time, room and teacher |
| `countdown` / `memo` | your dashboard modules; add the name to pick one: `countdown exams` |
| `calc` | the calculator's last answer (Lock Screen too); tapping it opens Orbit's calculator in Safari. Apple doesn't allow keys on widgets, so the sums are done in the app |
| `homework`, `grades`, `reminders`, `today` | like the dashboard cards |

The widget draws from the timetable, colours and dashboard in Notesino, which uploads them to your account when they change. Without network it shows the last copy.

Already have the plain script from this folder? Run it once (▶), choose **Paste widget code**, and paste the code from **Copy widget code** in the same place in Notesino.
