# Orbit widget for iPhone (Scriptable)

One widget for everything. It fills itself for the size you pick, on the Lock Screen and the Home Screen:

| Size | Shows |
|---|---|
| Lock Screen, inline | the lesson now and when it ends, or the next lesson |
| Lock Screen, circle | a countdown to the end of the lesson, or the next lesson and its time |
| Lock Screen, rectangle | the lesson now or next, and the most urgent thing (a test tomorrow, homework, lunch) |
| Small | the lesson now or next with a countdown, and one thing to know |
| Medium | the lesson now or next, plus lunch, homework and the next test |
| Large | the lesson now or next, today's lessons (tomorrow's after school), lunch, homework, the next test, a reminder and the calculator's last answer |

Texts follow Orbit's language (Slovak or English), colours follow Orbit's accent, light and dark. Tapping it opens Orbit.

## Set up
1. Install **Scriptable** (free) from the App Store.
2. In Orbit open **Me → Account → Widgets** and tap **Copy widget script**. The copied script already holds your personal widget code.
3. In Scriptable tap **+**, paste, and name the script **Orbit**. Tap ▶ for previews of the three Home Screen sizes.
4. Add a **Scriptable** widget (Home Screen: long-press → **+**; Lock Screen: long-press → **Customize**). Tap it and set **Script** = Orbit. **No Parameter needed.**

The widget draws from the timetable, lunch, homework, tests and the calculator in Orbit, which uploads them to your account when they change. Without network it shows the last copy.

Widgets set up earlier with a Parameter (`timetable`, `next`, `timeleft`, `countdown`, `memo`, `homework`, `grades`, `reminders`, `calc`) keep working.

Already have the plain script from this folder? Run it once (▶), choose **Paste widget code**, and paste the code from **Copy widget code** in the same place in Orbit.

On Android there is one **Orbit** home-screen widget too, with **Today** and **Calculator** tabs.
