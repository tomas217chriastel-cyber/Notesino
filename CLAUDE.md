# Orbit

## Design work: build with one skill, then review

For any design, redesign or new screen in this project:

1. **Build** with the taste skill (`taste-skill:design-taste-frontend`). Don't also use `frontend-design:frontend-design` for the same job: they overlap, and mixing them makes the result unpredictable.
2. **Critique**: run `design:design-critique` on the result and fix what it finds.
3. **Accessibility**: run `design:accessibility-review` (contrast, keyboard use, touch-target size) and fix what it finds.
4. **Words**: polish the on-screen text with `taste-skill:taste-copywriting`.

The owner's rule still applies: a redesign starts with screenshots of every window and a full preview, and nothing goes into the real app until the owner says yes.
