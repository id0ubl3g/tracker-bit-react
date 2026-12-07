# TrackerBit React

<!-- markdownlint-disable MD033 -->

<div align="center">
  <img src=".github/satellite-logo.png" alt="Satellite Logo" width="130">
  <h1><b>TrackerBit React</b></h1>
  <p>React dashboard to follow the availability of websites, domains, subdomains and APIs monitored.</p>
  <p>
    <img src="https://img.shields.io/github/last-commit/id0ubl3g/tracker-bit-react?style=flat&logo=git&logoColor=white&color=0080ff" alt="Last Commit">
    <img src="https://img.shields.io/github/languages/top/id0ubl3g/tracker-bit-react?style=flat&color=0080ff" alt="Top Language">
    <img src="https://img.shields.io/github/languages/count/id0ubl3g/tracker-bit-react?style=flat&color=0080ff" alt="Languages Count">
  </p>
</div>

<p align="center">
  <img src=".github/dashboard.png" alt="Dashboard with the Response Time chart of every monitor over the last 24 hours, the legend to show one monitor at a time, the peaks cut at the top of the scale, the hatched pauses of TrackerBit and the Monitor Performance cards with the provider and the DNS next to the name, uptime, average and maximum" width="100%">
</p>

<!-- markdownlint-enable MD033 -->

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Pages](#pages)
- [Dashboard](#dashboard)
- [Monitors](#monitors)
  - [Monitor History](#monitor-history)
  - [Maintenance Windows](#maintenance-windows)
- [Incidents and Instability](#incidents-and-instability)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Manual Installation (Ubuntu/Debian)](#manual-installation-ubuntudebian)
- [Environment Configuration](#environment-configuration)
- [Running the Application](#running-the-application)
- [Example Use Case](#example-use-case)
  - [From Registration to Maintenance](#from-registration-to-maintenance)
- [How the Frontend Talks to the API](#how-the-frontend-talks-to-the-api)
- [How the Measures Are Shown](#how-the-measures-are-shown)
- [License](#license)

## Overview

TrackerBit React is the web client of the [TrackerBit Gin API](https://github.com/id0ubl3g/tracker-bit-gin-api), built with React, Vite and TypeScript. It lists the monitors registered in the API, shows how long each one takes to answer and whether it is online, offline, unstable or in maintenance, and turns the check history into charts, an availability timeline, incidents and instability episodes. Monitors are created, edited, reordered and deleted from the **Monitores** page, which also opens the history of each monitor and its maintenance windows. Everything the API checks shows up on its own: the pages refresh every minute while they are open.

## Features

- **Dashboard** with the **Response Time** chart of every monitor in one place, a legend to show only one monitor, and the **Monitor Performance** cards with uptime, average, maximum and a small chart of each monitor
- Period selector with **1h**, **6h**, **24h**, **7d**, **1 mês**, **2 meses** and more, up to 6 months, or any custom interval from the calendar. Changing it updates the chart and the availability timeline together
- A chart scale that follows the normal behavior of the monitors: peaks above it are cut at the top and marked with ▲ and their value, failures are marked in red on the bottom line and maintenance windows appear as gray hatched bands
- Pauses of TrackerBit itself, when its network failed or it was not running, drawn as a bluish gray band hatched the other way, with the reason on hover. The line is cut wherever checks are missing, instead of joining the points around the gap, so a pause is never read as a site going down
- Tooltips with the time, the monitor name and its color mark, and the **Servidor** and **Rede** measures on separate lines, with the exact value of each check. The tooltip does not follow the pointer into it, and scrolls with the mouse wheel when it holds more than fits
- **Monitores** table with no horizontal scroll: name, URL with the protocol tag (**HTTPS**, **HTTP · Sem SSL** or **HTTPS · Certificado inválido**), type, status with the last error cut to one line of the same width (full text on hover), response time with the server and network measures, last check and four actions (**Histórico**, **Editar**, **Manutenção** and **Excluir**)
- Drag and drop, or the arrows, to change the order of the monitors, the same order used in every page and chart
- Monitor types **Site**, **API**, **DNS**, **Ping** and **Porta**, detected from the address or picked by hand, each with its own color and its own slow limit.
- History of each monitor with uptime, average, minimum, maximum and P95, its chart, the **Availability Timeline** and the list of every check, filtered by incidents or instability. Squares with a peak get an orange mark on top, and their tooltip shows the peak, its time and how far it is from the normal of the monitor
- The provider of each monitor (Hostinger, Cloudflare, Google Cloud…), found by the API on its own from the answer of the site, with nothing to fill in, shown under the URL on the **Monitores** page, next to the name in the **Monitor Performance** cards and in the history of the monitor. Next to it comes who answers the DNS of the domain, as in **Google Cloud · DNS Hostinger** or **Hostinger · DNS Hostinger**
- Maintenance windows for one or more monitors, started now or scheduled, for a fixed length, until a date or until ended by hand. Monitors are not checked during a window, two windows of the same monitor cannot overlap, and the reason appears when hovering the monitor
- **Incidentes** and **Instabilidade** pages with a timeline per monitor, the episodes grouped by day (open and resolved falls, instability alerts going on now or in the period), and a summary with availability, time down, mean recovery, the longest and shortest episodes, the most common error and the busiest hour
- Badge on the sidebar with the number of monitors unstable right now
- Data kept in memory between pages, so going back to a page shows it right away while it refreshes

## Pages

| Route | Page |
| ----- | ---- |
| `/` | Dashboard with the response time chart and the monitor cards |
| `/monitors` | Monitors table with ordering, history, edit, maintenance and delete |
| `/incidents` | Incidents: the periods when a monitor was offline |
| `/instability` | Instability: the periods when a monitor answered slower than its limit |

## Dashboard

The dashboard opens on the last 24 hours. The **Response Time** chart shows every monitor in its own color, and clicking a monitor in the legend shows only that one. The scale follows the normal behavior of the monitors, so one slow answer does not flatten the rest: peaks above the scale are cut and marked at the top with their value. Below the chart, **Monitor Performance** shows a card for each monitor with its status, address, last check, uptime, average and maximum in the period, three at a time.

## Monitors

The **Monitores** page lists every monitor in the order chosen by dragging the handle or using the arrows. The response column shows the **Servidor** time and the network latency below it, and the status column shows **Online**, **Offline**, **Instável** or **Em manutenção**, with the end and the reason of the window.

<!-- markdownlint-disable MD033 -->

<p align="center">
  <img src=".github/monitors.png" alt="Monitores table with six monitors, their URL with the provider and the DNS below it, type, status, the server time with the network latency below it, the last check and the history, edit, maintenance and delete actions; one monitor is unstable above its limit of 909 ms and one is in maintenance until 15:02 for a server migration" width="100%">
</p>

<!-- markdownlint-enable MD033 -->

**Novo monitor** opens the form: name, type (or **Detectar automaticamente**), the address, the slow limit and the color in the charts. The monitor is checked as soon as it is saved.

<!-- markdownlint-disable MD033 -->

<p align="center">
  <img src=".github/monitor-form.png" alt="Novo monitor form with the name, the type on Detectar automaticamente, the site or URL, the slow limit drawn from the history by default and the chart colors" width="100%">
</p>

<!-- markdownlint-enable MD033 -->

### Monitor History

The history icon opens the monitor in a large window, with its own period selector. **Visão geral** shows the number of checks, uptime, average, minimum, maximum and P95, the response time chart and the **Availability Timeline**, where each square sums the checks of its part of the period. **Histórico** lists every check, and **Incidentes** and **Instabilidade** keep only the checks of those episodes.

<!-- markdownlint-disable MD033 -->

<p align="center">
  <img src=".github/history.png" alt="History of a monitor over 7 days, with its provider and DNS: checks, uptime, average, minimum, maximum and P95, the response time chart with the tooltip showing the monitor name, Servidor 178 ms and Rede 13 ms, the failures marked in red and the availability timeline" width="100%">
</p>

<!-- markdownlint-enable MD033 -->

### Maintenance Windows

The wrench icon opens the maintenance windows of the monitor. A window covers one or more monitors, starts now or at a scheduled time and lasts **30 min**, **1 h**, **2 h**, **4 h**, until a date (**Até…**) or until it is ended by hand (**Até eu encerrar**). While it lasts, the monitor is not checked, nothing opens an incident or an instability episode and the period does not count in the uptime; what was open is closed when the window starts. A monitor cannot have two windows at the same time. An active window can be ended early with **Encerrar agora**, and a scheduled one can be canceled.

<!-- markdownlint-disable MD033 -->

<p align="center">
  <img src=".github/maintenance.png" alt="Maintenance of a monitor with the window in progress for a server migration and its Encerrar agora button, then the new window form with the monitors, the start now or scheduled, the length and the reason" width="100%">
</p>

<!-- markdownlint-enable MD033 -->

## Incidents and Instability

**Incidentes** shows when a monitor was offline and **Instabilidade** when it answered slower than its limit. Both open with a banner of the current state, a timeline of each monitor in the period, the episodes grouped by day, and a side panel with the **Resumo** and the **Mais afetados**. An incident is a fall: it is **Em andamento** until the first check that is not offline, then **Resolvido**. An instability is an alert, not something resolved: its tabs are **Agora**, the monitors unstable now, and **Alertas**, every instability that started in the period, and its summary counts the **Alertas**, who is **Instável agora** and the **Tempo instável**, which tells a lone peak from a long slowness. An instability ends only after one hour without slow checks, shows **Estabilizando** while it waits and **Encerrado** after it.

<!-- markdownlint-disable MD033 -->

<p align="center">
  <img src=".github/incidents.png" alt="Incidentes over 7 days with the banner Todos os monitores no ar, the timeline of each monitor with the falls in red, the resolved incidents grouped by day with their error, time and checks, and the summary with availability, time down and mean recovery" width="100%">
</p>

<p align="center">
  <img src=".github/instability.png" alt="Instabilidade over 7 days with two monitors unstable, the timeline of each monitor with the slow periods in orange, the resolved episodes with their response range and limit, and the summary with the unstable time, the worst response and the limits drawn from the history" width="100%">
</p>

<!-- markdownlint-enable MD033 -->

## Project Structure

```plaintext
└── tracker-bit-react/
  ├── .github/
  │   ├── dashboard.png
  │   ├── history-checks.png
  │   ├── history.png
  │   ├── incidents.png
  │   ├── instability.png
  │   ├── maintenance.png
  │   ├── monitor-form.png
  │   ├── monitors.png
  │   └── satellite-logo.png
  ├── public/
  │   ├── apple-touch-icon.png
  │   ├── favicon.ico
  │   └── favicon.png
  ├── src/
  │   ├── assets/
  │   │   └── logo.png
  │   ├── components/
  │   │   ├── charts/
  │   │   │   ├── AvailabilityTimeline.tsx
  │   │   │   └── LatencyChart.tsx
  │   │   ├── CardPager.tsx
  │   │   ├── LearningTag.tsx
  │   │   ├── MaintenanceModal.tsx
  │   │   ├── MeasureLines.tsx
  │   │   ├── MonitorFormModal.tsx
  │   │   ├── MonitorHistoryModal.tsx
  │   │   ├── PageLoader.tsx
  │   │   ├── PeriodSelector.tsx
  │   │   ├── ProtocolTag.tsx
  │   │   ├── ProviderTag.tsx
  │   │   ├── SeriesMark.tsx
  │   │   ├── Sidebar.tsx
  │   │   ├── Skeletons.tsx
  │   │   ├── Splash.tsx
  │   │   ├── StatusBadge.tsx
  │   │   └── VirtualTable.tsx
  │   ├── hooks/
  │   │   ├── useChecks.ts
  │   │   ├── useElementSize.ts
  │   │   ├── useHistoryModal.ts
  │   │   ├── useIncidents.ts
  │   │   ├── useMaintenanceWindows.ts
  │   │   ├── useMonitors.ts
  │   │   ├── usePolling.ts
  │   │   └── useSortableRows.ts
  │   ├── lib/
  │   │   ├── api.ts
  │   │   ├── cache.ts
  │   │   ├── colors.ts
  │   │   ├── format.ts
  │   │   ├── incidents.ts
  │   │   ├── metrics.ts
  │   │   ├── order.ts
  │   │   └── period.ts
  │   ├── pages/
  │   │   ├── Dashboard.tsx
  │   │   ├── Incidents.tsx
  │   │   └── Monitors.tsx
  │   ├── App.tsx
  │   ├── index.css
  │   ├── main.tsx
  │   ├── types.ts
  │   └── vite-env.d.ts
  ├── .env.example
  ├── .gitignore
  ├── index.html
  ├── package-lock.json
  ├── package.json
  ├── tsconfig.json
  ├── vite.config.ts
  ├── LICENSE
  └── README.md
```

## Prerequisites

To run TrackerBit React, use Ubuntu 22.04, 24.04 or 26.04 (or a similar Debian-based system) with Node.js 20.19+ or 22.12+ and npm. The [TrackerBit Gin API](https://github.com/id0ubl3g/tracker-bit-gin-api) must be running, by default on `http://localhost:8080`, with `http://localhost:5173` in its `CORS_ALLOWED_ORIGINS`.

## Manual Installation (Ubuntu/Debian)

Update system & install base dependencies

```sh
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl
```

Install Node.js 22 from NodeSource:

```sh
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

For other systems, follow the official guide: [https://nodejs.org/en/download](https://nodejs.org/en/download)

## Environment Configuration

Configure environment variables

```sh
cp .env.example .env
```

| Variable | Description |
| -------- | ----------- |
| `VITE_API_URL` | Base URL of the TrackerBit Gin API, `http://localhost:8080` by default |

## Running the Application

```sh
git clone https://github.com/id0ubl3g/tracker-bit-react
cd tracker-bit-react
npm install
npm run dev
```

The `npm run dev` command starts the Vite development server on `http://localhost:5173`.

| Command | Description |
| ------- | ----------- |
| `npm run dev` | Start the development server |
| `npm run build` | Type-check the code and build the production bundle into `dist/` |
| `npm run preview` | Serve the production bundle locally |

To see the pages with a long history right away, the API has a seed that fills a separate database with a week of made-up checks. In the API folder, run `make seed` and then `make api-mock`, and open the frontend as usual.

## Example Use Case

### From Registration to Maintenance

1. Start the API and the frontend, then open `http://localhost:5173`.
2. Open **Monitores** and press **Novo monitor**. Fill in the name and the address, for example `exemplo.com`, and press **Cadastrar e verificar**. The monitor appears in the table with its first check.
3. Drag the monitor by its handle to put it first. The same order is used in the dashboard and in the charts.
4. Back on the **Dashboard**, follow its response time in the chart. Hover a point to see the time, the **Servidor** and the **Rede** measures of that check.
5. Press the history icon of the monitor to see its uptime, average, P95 and every check of the period.
6. Before working on the site, press the wrench icon, write the reason, pick **1 h** and press **Iniciar manutenção**. The monitor shows **Em manutenção** until the window ends, and no check runs in that hour.
7. If the site goes down or slows down later, the episode appears in **Incidentes** or **Instabilidade**, and the sidebar shows how many monitors are unstable.

## How the Frontend Talks to the API

1. Every request goes to `VITE_API_URL` under `/api/...` and is answered with JSON in the `{ "data": ... }` format of the API. An error shows its message, and form errors are shown under each field.
2. Monitors, checks, incidents and maintenance windows are read every 60 seconds while the page is visible, and right away when the tab comes back to the front.
3. The checks of a period are read once for every monitor and kept in memory for the last periods opened, so switching back to them is instant.
4. Creating a monitor, editing it, reordering, deleting and starting or ending a maintenance window call the API and refresh the lists right after.

## How the Measures Are Shown

| Measure | Meaning |
| ------- | ------- |
| **Servidor** | From the request sent to the first byte of the answer, the time the server takes to answer. The main measure, shown in the charts and used for the slow limit |
| **Rede** | The time to open the connection with the server, the network latency between TrackerBit and the site |

A peak can come from the site or from the network of TrackerBit. A high **Servidor** with a normal **Rede** comes from the site. When several sites on different providers slow down at the same time, the cause is TrackerBit: the API discards that round and the chart shows a pause instead.

A check is **Instável** when the **Servidor** time is above the limit of the monitor. Unless the form sets one, it comes from the history: 3 times the normal time of the last 7 days and at least 300 ms above it, up to 1.500 ms, so a site that answers in 25 ms is **Instável** above 325 ms. In its first 3 days a monitor is learning: its limit starts at 1.500 ms and eases down to that value. A learning monitor carries an **Aprendendo** tag with its progress on the **Monitores** page and in the **Monitor Performance** cards, and its history explains the limit now and the one it is going to, counts the checks of the period above that one, which do not count yet, and draws it as a dashed line on the chart. A monitor is **Instável** only when 3 of its last 5 checks are above the limit, so a lone peak shows on the charts without an alert. The **Instabilidade** page shows the limits of all monitors and which are still learning. In the charts, a **Pico** is an answer above that limit, or at least twice the median of the period and 100 ms above it; peaks in a row count as one. DNS monitors show only the resolution time, and Ping and Porta monitors show the round trip and the connection time.

## License

This project is licensed under the terms of the [Apache License 2.0](http://www.apache.org/licenses/LICENSE-2.0). See the [LICENSE](./LICENSE) file for details.
