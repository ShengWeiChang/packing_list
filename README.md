# Packing List

> A modern web application for managing travel packing lists with multi-language support and offline-first architecture.

## Features

- **Multi-checklist management** — Create unlimited checklists with drag-and-drop reordering
- **Categorized packing** — Organize items by category with quantity tracking
- **Undo and redo** — Recover recent checklist changes within the current tab
- **Progress visualization** — Real-time packing progress with visual indicators
- **i18n support** — English, Traditional Chinese, Spanish, Japanese, Korean, French, and Portuguese
- **Responsive design** — Touch item actions and desktop hover controls
- **Light and dark appearance** — Follow the system initially, then keep your manual choice
- **Accessibility features** — Keyboard operation and labelled controls
- **Offline-first** — Local storage with cross-tab synchronization

## Quick Start

**Prerequisites:** Node.js 24.x (see `.nvmrc`)

```bash
# Clone the repository
git clone <repo-url>
cd packing_list

# Install dependencies
npm install

# Start development server
npm run dev
```

Optional: the Firebase account preview runs only in development mode; production remains guest-only. See [Firebase development setup and tests](docs/testing-guide.md#firebase-development-preview) before enabling it.

## Tech Stack

- **Frontend:** Vue 3 (Composition API), Vite
- **Type checking:** TypeScript + vue-tsc for application code and Vue templates (see the Code Quality Guide)
- **Styling:** Tailwind CSS
- **Testing:** Vitest, Playwright, @vue/test-utils
- **i18n:** vue-i18n
- **Storage:** localStorage with cross-tab sync

## Scripts

```bash
# Development
npm run dev              # Start dev server
npm run build            # Build for production
npm run serve            # Preview production build

# Testing
npm test                 # Run tests in watch mode
npm run test:coverage    # Generate coverage report
npm run test:e2e         # Run E2E tests
sh scripts/ci-container.sh focused # Run high-risk tests in Linux (Docker required)

# Code Quality
npm run lint             # Lint code
npm run format           # Format code
npm run validate         # Lint + format check
npm run typecheck        # Check source scope, types, and compiler contracts
```

## Project Structure

```
packing_list/
├── docs/                # Documentation
├── source/              # Application source
│   ├── assets/          # Bundled visual assets
│   │   └── completion/  # Packing completion illustrations
│   ├── components/      # Vue components
│   ├── composables/     # Composition API hooks
│   ├── data/            # Default data
│   ├── i18n/            # i18n configuration
│   ├── locales/         # Translation files
│   ├── models/          # Data models
│   ├── services/        # Business logic
│   └── utils/           # Utility functions
└── tests/               # Test suites
    ├── component-tests/ # Component tests
    ├── end2end-tests/   # End-to-end tests
    ├── test-setup/      # Test setup
    └── unit-tests/      # Unit tests

```

## Documentation

- **[Product Specification](docs/product-spec.md)** — Feature requirements and data models
- **[Code Quality Guide](docs/code-quality.md)** — Coding standards and best practices
- **[Testing Guide](docs/testing-guide.md)** — Test architecture and conventions
- **[Asset Governance](docs/assets.md)** — Visual asset ownership, replacement contracts, and verification

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/new-feature`)
3. Run checks (`npm run validate && npm run typecheck && npm run test:run`)
4. Commit your changes (follows conventional commits)
5. Push to the branch (`git push origin feature/new-feature`)
6. Open a Pull Request

CI/CD pipeline runs automatically on all PRs (linting, tests, build).

## License

MIT
