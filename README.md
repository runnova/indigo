# Indigo Client
The cooler [OriginChats](https://originchats.com) client. Currently under development.<br>
Licensed under MPL 2.0. You can [contribute](https://github.com/runnova/indigo/pulls) too! (issues go [here](https://github.com/runnova/indigo/issues))

<hr>

## Usage

```bash
$ npm install # or pnpm install or yarn install
```

## Available Scripts

To Run the app in the development mode, In the project directory, you can run:

```sh
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) to view it in the browser.

### Build it yourselves
To build the app for production to the `dist` folder:
```sh
npm run build
```
It correctly bundles the project in production mode and optimizes the build for the best performance.

## What Indigo does
- Much faster and optimal than the official client, decreases much of the overall bloat.
- 

## All Features
- Multiple synchronous servers (idle server optimizations)
- configuration to handle idle connections differently (ex: to keep only dms connected)
- Twemoji (optional)
- packet signing with Rotur
- Reactions, quick reactions, replies (reply previews)
- setting to configure the quick reactions.
- gif search and explore (with "Im Feeling Lucky" random gif selector, gif tags and sorting)
- custom sicker and emoji search from all connected servers
- message searching
- Inbox view and channel pinned messages
- self roles (display and configuration)
- infinte chat scroll, jump to message
- Support and UI for stacked CSS themes
- custom CSS, colors and font customization options
- Addons support with multiple hooks and UI capabilities with inbuilt and third party addon loading support. 
- single-click message translation
- message markdown rendering and a global markdown toggle
- user bio markdown rendering
- global animation toggle (preserves browser motion setting)
- global profile overlay toggle
- setting to display the actual channel name above the channel display name   
- setting to display the count of unread messages
- setting to stop showing others that you are typing.
- setting to log all messages (even if they are deleted)
- setting to preload channels on hovering them.
- setting to change the ping noise.
- setting to follow user defined rotur theme colors on their profile card.
- profile-overlay and profile-video-bg support
- attachments and attachment uploading
- fullscreen attachment preview (easy zoom and download)
- view raw message content as JSON in message actions
- nicknames, pronouns, groups, banner, user index and credit balance display.
- member-list, member profile view with activities and status texts and presence.
- roles, role grouping in members list role icons and role colors (gradients)
- show user client and device type in member list
- multiple channel type support (link channels, forums, VCs [barebone] and announcement)
- automatically derived channel icons from channel name
- Favorite channels: view all your favorite channels across servers like a single server
- DMs server support (use any server as DMs). [barebones] e2ee support. 
- collapse joined threads in forums in the channel bar.
- show recently active users on the channel bar.
- local version cache and updation.
- server groups, live reordering, group naming and group colouring
- dialog window manager with layering, snapping and resizing controls.
- chat across channels across servers with multiple chat panes with fractional pane splitting.
- multiple channel tabs across all fractional panes.
- resize channel bar, server bar, member list and all workspace panes.
- channel content cache, unsent messages queue and ephemeral messages
- full slash command support.
- mention, channel, slash command, emoji autocomplete in the composer
- spotlight search, search channels, dms and servers on the go.
- in-place message editing, draft cancellation and message deletion
- hotkey support (up arrow to edit last message) 
- render server side embeds
- quote message: create a quote image out of a message and upload it.
- status presence and text setting
- capable typing display with custom user typing-text cosmetic support.
- feature to edit the client name in the client handshake, so that it reports as a different client to others.
- saved state, indigo remembers the channel, the post, the server and the pane widths and every setting.
- server explore page with multiple public server directories.
