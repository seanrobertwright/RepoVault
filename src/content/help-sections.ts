export interface HelpSection {
  id: string;
  title: string;
  content: string; // markdown string
}

export const HELP_SECTIONS: HelpSection[] = [
  {
    id: "overview",
    title: "Getting Started",
    content: `Welcome to **RepoVault** -- your personal GitHub repository manager. RepoVault syncs with your GitHub account and gives you powerful tools to organize, discover, and compare repositories.

- **Sidebar navigation** on the left lets you jump between pages: Dashboard, Trending, Collections, Projects, Tags, Scout, All Repos, Compare, and Settings
- The **search bar** in the top header lets you quickly filter repos on any page
- Your repos are automatically synced from GitHub and kept up to date based on your sync interval
- Click the **theme switcher** in the sidebar footer to change the look and feel

![Dashboard](/screenshots/dashboard.png)`,
  },
  {
    id: "dashboard",
    title: "Dashboard",
    content: `The Dashboard is your home base -- it shows all your starred, forked, and owned repositories at a glance. Use the filter chips at the top to narrow down what you see.

- **Filter chips** -- toggle between \`Starred\`, \`Forked\`, \`Own\`, or \`My Repos\` to focus on specific repo types
- **Search bar** -- type to instantly filter repos by name or description
- **Sort dropdown** -- sort by stars, name, date updated, or date created
- **Auto-sync** -- repos are periodically synced from GitHub; check the last-synced timestamp to see when data was last refreshed
- **Repo cards** -- click any card to open the built-in file viewer and explore the repo's contents

![Dashboard](/screenshots/dashboard.png)`,
  },
  {
    id: "trending",
    title: "Trending",
    content: `Discover what's popular on GitHub with the Trending page. It has two tabs to help you find interesting repos.

- **For You** -- personalized recommendations based on your starred repos and interests
- **Explore** -- browse trending repos across all of GitHub
- **Save repos** -- click the bookmark icon on any trending repo to add it to your library
- **Sort options** -- sort trending results by stars, forks, or recency
- Cards show key stats like stars, forks, primary language, and description

![Trending](/screenshots/trending.png)`,
  },
  {
    id: "collections",
    title: "Collections",
    content: `Collections let you group repos by theme, project, or any category you choose. Think of them as folders with color coding.

- **Create a collection** -- click the "New Collection" button, give it a name, and pick a color
- **Color coding** -- each collection gets a colored badge so you can visually distinguish them
- **Add repos** -- from any repo card, use the collection menu to add or remove it from collections
- **Organize by theme** -- group repos like "Machine Learning Tools", "Design Systems", or "Weekend Projects"
- Collections appear in the sidebar for quick access

![Collections](/screenshots/collections.png)`,
  },
  {
    id: "projects",
    title: "Projects",
    content: `Projects are a more structured way to group repos -- ideal for tracking related repositories you're actively working with.

- **Create a project** -- click "New Project" and give it a name and optional description
- **Add repos** -- assign repos to projects to keep related code together
- **Drag-and-drop reorder** -- arrange repos within a project by dragging them into your preferred order
- **Project detail view** -- click into a project to see all its repos with full card details
- Projects support sorting by name, stars, or your custom drag order

![Projects](/screenshots/projects.png)`,
  },
  {
    id: "tags",
    title: "Tags",
    content: `Tags provide a flexible labeling system for your repos. Some are auto-generated from GitHub topics, and you can add your own.

- **Auto-generated tags** -- pulled from GitHub topics on your repos
- **Manual tagging** -- add custom tags to any repo for your own categorization
- **Color-coded badges** -- tags are displayed as colored badges on repo cards
- **Filter by tag** -- click any tag to filter and see only repos with that label
- The Tags page shows all tags with repo counts so you can see your most-used categories

![Tags](/screenshots/tags.png)`,
  },
  {
    id: "scout",
    title: "AI Scout",
    content: `AI Scout is your personal repo recommendation engine. Chat with it to discover repos you might not have found on your own.

- **Chat interface** -- ask Scout questions like "Find me a fast React state manager" or "What are good Rust CLI tools?"
- **Smart suggestions** -- Scout analyzes your existing library and interests to make personalized recommendations
- **Save to library** -- when Scout suggests a repo you like, save it directly to your library with one click
- **Conversational** -- ask follow-up questions to refine recommendations
- Scout results show full repo details including stars, language, and description

![AI Scout](/screenshots/scout.png)`,
  },
  {
    id: "all-repos",
    title: "All Repos",
    content: `The All Repos page gives you a comprehensive view of every repository in your library -- no filters, no categories, just everything.

- **Full list** -- see every repo you've saved, starred, or forked in one place
- **Search** -- use the search bar to find any repo by name or description
- **Sort** -- sort by stars, name, date updated, or date created
- **Quick access** -- click any card to jump into the file viewer
- This is the best page when you know the repo name but can't remember which collection or project it's in

![All Repos](/screenshots/all-repos.png)`,
  },
  {
    id: "compare",
    title: "Compare",
    content: `The Compare page lets you put two repositories side by side to evaluate them against each other.

- **Select repos** -- pick two repos from your library to compare
- **Stats comparison** -- see stars, forks, open issues, and size side by side
- **Language breakdown** -- compare primary languages and language distribution
- **Activity metrics** -- compare recent commit activity and update frequency
- Great for deciding between similar libraries or frameworks

![Compare](/screenshots/compare.png)`,
  },
  {
    id: "settings",
    title: "Settings",
    content: `The Settings page lets you configure how RepoVault behaves and looks.

- **GitHub sync interval** -- choose how often RepoVault syncs with GitHub (e.g., every 30 minutes, hourly, daily)
- **Re-sync button** -- trigger an immediate sync with GitHub to pull the latest data
- **Glow intensity** -- control the neon glow effect intensity across the UI (Off, Light, Medium, Heavy)
- **Keyboard shortcuts** -- view the full list of keyboard shortcuts available throughout the app
- Changes are saved automatically and persist across sessions

![Settings](/screenshots/settings.png)`,
  },
  {
    id: "themes",
    title: "Themes & Customization",
    content: `RepoVault comes with 6 hand-crafted themes, each with its own color palette and personality. Switch themes from the sidebar footer.

- **Tron** -- cool cyan/blue neon on dark background (the default)
- **Ares** -- fiery red and orange tones for a bold look
- **Clu** -- warm amber and gold with a retro feel
- **Athena** -- elegant emerald and green hues
- **Aphrodite** -- soft pink and rose accents
- **Poseidon** -- deep ocean blue and teal

**Glow intensity** controls how prominent the neon glow effects are:
- \`Off\` -- no glow effects, clean flat look
- \`Light\` -- subtle glow on interactive elements
- \`Medium\` -- balanced glow (default)
- \`Heavy\` -- maximum neon glow for the full cyberpunk experience

Switch themes anytime from the **theme switcher** in the sidebar footer. Your choice is saved and persists across sessions.`,
  },
];
