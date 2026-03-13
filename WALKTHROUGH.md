# RepoVault: Tags and Collections Walkthrough

This document outlines the recent implementations added to support Tags and Collections in the RepoVault application.

## 1. What was accomplished

- **Global Management Pages**: Created dedicated pages for Tags (`/tags`) and Collections (`/collections`), fetching user-specific real data via Prisma.
- **Repository Linking UI**: Extended the Repository Detail Page (`/repos/[id]`) with a `TagManager` and a new `CollectionManager` to seamlessly add or create links.
- **API Routes**: Built and secured identical global and repo-specific API routes for tags and collections using `NextAuth.js`.
- **Bug Fix**: Addressed a TypeScript bug where Next.js 15+ request handler `params` are Promises, and fixed an issue where tag payload destructuring failed during creations.

## 2. Changes Made

### API Routes
- `src/app/api/tags/route.ts` - GET/POST/DELETE global tags
- `src/app/api/repos/[id]/tags/route.ts` - POST/DELETE tag to a repo
- `src/app/api/collections/route.ts` - GET/POST/DELETE global collections
- `src/app/api/repos/[id]/collections/route.ts` - POST/DELETE collection to a repo
- `src/app/api/repos/[id]/notes/route.ts` - PATCH repository personal notes

### Server Components
- `src/app/(dashboard)/repos/[id]/page.tsx` - Extended server query to fetch tags, collections, and pass them to the interactive panel.
- `src/app/(dashboard)/tags/page.tsx` - Replaced mock data with a server-side Prisma query fetching global tags and their repository count.
- `src/app/(dashboard)/collections/page.tsx` - Server component fetching collections. Added `src/app/(dashboard)/collections/collections-client.tsx` to handle the interactive modal state creation. 

### Interactive Client Components
- Added `CollectionManager` and `CollectionBadge` (mirrored from the Tags interface) to manage the list of collections assigned to a specific repository.
- Wired all API calls into the `RepoDetailPanel` to optimize UI interactions and provide fallback error handlers.

## 3. UI Enhancements: Repo Thumbnails & Global Logo

To give RepoVault a more premium and established feel, we enhanced the styling of the main layout and the repository cards:
- **Global Logo**: Replaced the default Database icon in the Sidebar with the `logo.svg` image. It features a glowing pink shadow that matches the theme seamlessly.
- **OpenGraph Hover Previews**: Integrated the `opengraph.githubassets.com` API into the `RepoCard` components. 
   - A high-quality image of the GitHub repository dynamically fades in from opacity 0 to 20% when hovered, functioning as a stylish background.
   - Text elements are enhanced with a `drop-shadow` to ensure legibility when the darker backing fades in.

````carousel
![Logo in Top Right corner](c:\Users\seanr\.gemini\antigravity\brain\3da7662d-5d02-48d9-9fd4-1d5a7ee910c3\top_right_logo_zoom_1773350827279.png)
<!-- slide -->
![Hover State of RepoCard](c:\Users\seanr\.gemini\antigravity\brain\3da7662d-5d02-48d9-9fd4-1d5a7ee910c3\repo_card_hover_state_1773350787630.png)
````

## 4. How to Verify

1. Ensure your local dev server is running on `http://localhost:6809` (`npm run dev`).
2. Notice the RepoVault logo in the top right of any dashboard page.
3. Check your `Dashboard` or a `Collection` Page and hover over a Repository card. The background thumbnail should smoothly slide and fade in.
4. **Tags Management:** Try clicking "Add Tag" -> "Create New Tag" and input a name/color. Verify it saves. Then refresh to make sure it persists.
5. **Collections Management:** Try creating a "Favorites" collection in the same manner. Verify the color pill is displayed. 
6. Navigate back to the Dashboard, then click **Tags** in the left sidebar to confirm that the newly created tag exists with a "1" in the Repo Count column.
7. Click **Collections** in the sidebar to verify the same logic holds for the collection page.

## 5. Feature: Trending Repos (AI Powered)

To help you discover new and exciting open-source projects, we added a **Trending Repos** feature powered by **Anthropic's Haiku 4.5**. 

### How it works:
- **Local Claude Code Integration**: Instead of requiring you to input an API key, RepoVault securely runs the `claude` CLI locally in the background using your existing authenticated session.
- **Context-Aware Recommendations**: It fetches your current repositories (including their descriptions, languages, and tags) and compares them against the top 30 trending GitHub repositories created in the last 7 days.
- **AI Matching**: The Haiku model analyzes the data and selects the top 5 repositories that align perfectly with your interests, providing a personalized 2-sentence reason for each recommendation.

### Where to find it:
- A new **"AI Matches"** indicator sits at the leftmost position on your main Dashboard overview board.
- You can access the dedicated recommendation UI by clicking **Trending Repos** (with the ✨ Sparkles icon) in your sidebar.

## 6. Architecture Evolution: Python AI Agent & Settings

To provide more robust and strictly validated AI recommendations, we migrated the recommendation engine from a simple CLI wrapper to a dedicated **Python FastAPI backend**.

### Key Improvements:
- **Pydantic Validation**: We now use Pydantic models in Python to strictly enforce the structure of Anthropic's output (name and reason), ensuring the frontend never receives malformed data.
- **FastAPI Microservice**: The AI logic is now decoupled into a `python-agent` service running on `localhost:8000`.
- **Centralized Settings**: A new **Settings** page has been added to the sidebar. 
- **Claude OAuth Flow**: Clicking "Login to Claude Code" in Settings will securely trigger the CLI authentication process on your local machine, opening a browser window for a seamless login experience.

### Verification Steps:
1. Navigate to **Settings** in the sidebar.
2. Click **Login to Claude Code** and complete the auth if you haven't already.
3. Visit the **Trending Repos** page to see the Python agent in action, generating structured project matches!

## 7. Feature: Dockerization & WebTerm

RepoVault can now be run entirely within Docker, providing a consistent environment across different machines.

### Key Components:
- **`docker-compose.yml`**: Orchestrates the Next.js app, the Python agent, and persistent volumes.
- **Integrated WebTerm**: A built-in terminal powered by `ttyd` allows you to manage CLI tools directly from the browser.
- **Next.js & Python Isolation**: Both services are isolated but communicate securely over the Docker network.

### How to use:
1.  Ensure Docker and Docker Compose are installed.
2.  Run `docker-compose up --build`.
3.  Access the app at `http://localhost:6809`.
4.  Open the **Terminal** tab in the sidebar to run commands like `claude auth login` inside the container.
