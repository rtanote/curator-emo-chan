# BOCCO emo News Curator - Requirements

## Overview

A personalized news curation service powered by BOCCO emo. The system selects and summarizes articles from the user's Feedly subscriptions using AI, delivering curated news once daily when the radar sensor detects presence in the morning.

## User Stories

### US-1: Morning News Delivery
As a user, I want to receive a curated news digest from BOCCO emo when I enter the living room in the morning, so that I can efficiently catch up on important news during my busy morning routine.

### US-2: Category-based Delivery
As a user, I want to hear news organized by category (e.g., Technology, Business), so that I can easily understand information by topic area.

### US-3: Article Access
As a user, I want to access the original articles through the BOCCO emo app, so that I can read the full details of stories that interest me later.

### US-4: Feed Management
As a user, I want to configure priority and delivery settings for each feed through an admin panel, so that I can customize my curation preferences.

### US-5: Feedly Sync
As a user, I want my Feedly subscriptions to sync automatically, so that I don't have to manage feeds in two places.

## Functional Requirements

### FR-1: Feedly Integration
- FR-1.1: OAuth authentication for Feedly account linking
- FR-1.2: Fetch and sync subscribed feed list
- FR-1.3: Fetch and sync category information
- FR-1.4: Fetch article entries (expected 100-300 articles)
- FR-1.5: Manage sync state (last sync timestamp, etc.)

### FR-2: Curation Engine
- FR-2.1: Classify articles into approximately 5 categories
- FR-2.2: Score article relevance using LLM
- FR-2.3: Prioritize feeds marked as "always deliver"
- FR-2.4: Select 1-3 top articles per category
- FR-2.5: Generate voice-friendly summaries using LLM (max 250 characters per category)

### FR-3: URL Shortener
- FR-3.1: Generate short URLs for article links
- FR-3.2: Handle redirects from short URLs to original URLs
- FR-3.3: Track click counts (optional)

### FR-4: BOCCO emo Integration
- FR-4.1: Send messages via BOCCO emo Platform API
- FR-4.2: Send one message per category (approximately 5 messages total)
- FR-4.3: Attach shortened URLs to message text
- FR-4.4: Receive radar sensor detection events
- FR-4.5: Enforce once-per-day delivery limit

### FR-5: Admin Panel
- FR-5.1: Feedly OAuth connection button
- FR-5.2: Display feed list organized by category
- FR-5.3: Per-feed settings:
  - Priority level (high / normal / low)
  - Always deliver flag
  - Enable/disable toggle
- FR-5.4: Per-category delivery limit settings
- FR-5.5: Manual sync button
- FR-5.6: Display sync status and last sync timestamp
- FR-5.7: View delivery history

### FR-6: Delivery Trigger
- FR-6.1: Receive BOCCO emo radar sensor webhook
- FR-6.2: Configure active delivery time window (e.g., 6:00-9:00 only)
- FR-6.3: Reset daily delivery limit at midnight

## Non-Functional Requirements

### NFR-1: Performance
- NFR-1.1: Start delivery within 30 seconds of radar detection
- NFR-1.2: Respect Feedly API rate limits

### NFR-2: Scalability
- NFR-2.1: Prototype phase: Run on Raspberry Pi
- NFR-2.2: Scale phase: Design for migration to Cloudflare Workers + D1 + Vercel

### NFR-3: Cost
- NFR-3.1: Minimize running costs (utilize free tiers)
- NFR-3.2: Optimize LLM API usage

### NFR-4: Security
- NFR-4.1: Securely store Feedly tokens
- NFR-4.2: Securely store BOCCO emo API keys

## Constraints

- BOCCO emo speech messages are limited to approximately 250 characters
- Expected Feedly subscription count: 100-300 articles
- Expected category count: approximately 5
- BOCCO emo does not speak URLs (links are displayed in the app only)

## Glossary

| Term | Definition |
|------|------------|
| Feed | An RSS feed subscribed to in Feedly |
| Entry | An individual article within a feed |
| Category | A grouping of feeds by topic (e.g., Technology, Business) |
| Curation | The process of selecting high-relevance articles from a larger pool |
| Platform API | BOCCO emo Platform API (for sending messages, etc.) |
