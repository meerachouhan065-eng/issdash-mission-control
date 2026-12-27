# Contributing to ISSDash

Thanks for helping improve ISSDash. Small, focused pull requests are easiest to review.

## Local setup

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Before opening a pull request, run `npm run build` and describe any data-source or visual changes.

## Guidelines

- Keep telemetry calculations traceable to a public source.
- Preserve the pitch-black mission-control visual language and accessible contrast.
- Avoid committing API keys, generated `dist/` output, or large binary assets.
- Include a screenshot or short reproduction note for UI changes.

