# BOCCO emo News Curator - Task Breakdown

## Phase 1: Project Setup

### T-1.1: Repository Initialization
- [ ] Create monorepo structure
- [ ] Create packages/backend and packages/frontend directories
- [ ] Configure shared ESLint and Prettier settings
- [ ] Set up .gitignore

### T-1.2: Backend Environment Setup
- [ ] Initialize Hono + TypeScript project
- [ ] Configure Wrangler for Cloudflare Workers
- [ ] Set up Node.js runtime for local development
- [ ] Create D1 (SQLite) schema

### T-1.3: Frontend Environment Setup
- [ ] Initialize Next.js 14 (App Router) project
- [ ] Configure Tailwind CSS
- [ ] Install shadcn/ui components
- [ ] Set up environment variables

## Phase 2: Database & Foundation

### T-2.1: Implement DB Schema
- [ ] Create users table
- [ ] Create feeds table
- [ ] Create feed_settings table
- [ ] Create category_settings table
- [ ] Create short_urls table
- [ ] Create delivery_logs table
- [ ] Create daily_delivery_status table
- [ ] Create migration scripts

### T-2.2: DB Utility Functions
- [ ] Initialize D1 client
- [ ] Implement basic CRUD operations
- [ ] Implement transaction handling

## Phase 3: Feedly Integration

### T-3.1: OAuth Authentication Flow
- [ ] Create OAuth authorization URL endpoint
- [ ] Implement callback handler endpoint
- [ ] Store tokens securely
- [ ] Implement token refresh logic

### T-3.2: Feedly API Client
- [ ] Implement Feedly API client
- [ ] Fetch subscription list
- [ ] Fetch category list
- [ ] Fetch article entries
- [ ] Handle rate limiting

### T-3.3: Sync Processing
- [ ] Implement feed sync service
- [ ] Handle new feed additions
- [ ] Detect and handle feed deletions
- [ ] Track category changes
- [ ] Manage sync state

## Phase 4: Curation Engine

### T-4.1: Relevance Scoring
- [ ] Implement OpenAI API client
- [ ] Design scoring prompt
- [ ] Implement batch scoring
- [ ] Apply priority feed bonuses

### T-4.2: Article Selection
- [ ] Group articles by category
- [ ] Sort by score
- [ ] Apply per-category limits
- [ ] Handle "always deliver" feeds

### T-4.3: Summary Generation
- [ ] Design summary prompt
- [ ] Generate per-category summaries
- [ ] Validate character limits
- [ ] Optimize for voice delivery

## Phase 5: URL Shortener

### T-5.1: Short URL Generation
- [ ] Implement unique code generation
- [ ] Store in database
- [ ] Handle duplicate checks

### T-5.2: Redirect Handler
- [ ] Implement redirect endpoint
- [ ] Track click counts
- [ ] Handle invalid URLs (404)

## Phase 6: BOCCO emo Integration

### T-6.1: Platform API Client
- [ ] Implement BOCCO emo API client
- [ ] Send messages to rooms
- [ ] Attach URLs to messages
- [ ] Handle API errors

### T-6.2: Delivery Service
- [ ] Implement delivery execution logic
- [ ] Send per-category messages
- [ ] Log delivery records
- [ ] Enforce daily delivery limit

### T-6.3: Radar Webhook Handler
- [ ] Implement webhook endpoint
- [ ] Validate incoming requests
- [ ] Check delivery time window
- [ ] Trigger delivery process

## Phase 7: Admin Panel

### T-7.1: Authentication & Settings Page
- [ ] Feedly OAuth connection button
- [ ] Display connection status
- [ ] BOCCO emo API settings form
- [ ] Delivery time window settings

### T-7.2: Feed Management Page
- [ ] Display feed list by category
- [ ] Sync button
- [ ] Show last sync timestamp
- [ ] Per-feed settings UI:
  - [ ] Priority selector
  - [ ] Always deliver toggle
  - [ ] Enable/disable toggle

### T-7.3: Category Settings Page
- [ ] Display category list
- [ ] Max articles per category setting
- [ ] Display order setting
- [ ] Enable/disable toggle

### T-7.4: Delivery History Page
- [ ] Display delivery log list
- [ ] Date filter
- [ ] Message preview

### T-7.5: Dashboard
- [ ] Today's delivery status
- [ ] Recent delivery summary
- [ ] Feed and category counts
- [ ] Manual delivery button

## Phase 8: Testing & Debugging

### T-8.1: Unit Tests
- [ ] Feedly sync service tests
- [ ] Curation engine tests
- [ ] URL shortener tests
- [ ] Delivery service tests

### T-8.2: Integration Tests
- [ ] Feedly sync flow tests
- [ ] Delivery flow tests
- [ ] Webhook processing tests

### T-8.3: E2E Tests
- [ ] Admin panel operation tests
- [ ] Real device (BOCCO emo) integration tests

## Phase 9: Deployment Preparation

### T-9.1: Raspberry Pi Environment
- [ ] Set up Node.js environment
- [ ] Configure SQLite file location
- [ ] Set environment variables
- [ ] Create systemd service
- [ ] Set up midnight reset cron job

### T-9.2: Cloudflare Environment (Future)
- [ ] Configure Workers deployment
- [ ] Create D1 database
- [ ] Set up KV namespace (if needed)
- [ ] Configure custom domain

### T-9.3: Vercel Environment (Future)
- [ ] Create project
- [ ] Set environment variables
- [ ] Configure build settings

## Phase 10: Documentation

### T-10.1: Developer Documentation
- [ ] Write README.md
- [ ] Setup instructions
- [ ] Environment variable reference
- [ ] API specification

### T-10.2: Operations Documentation
- [ ] Delivery flow explanation
- [ ] Troubleshooting guide
- [ ] Log inspection guide

---

## Priority & Dependencies

```
Phase 1 (Setup)
    ↓
Phase 2 (DB Foundation)
    ↓
┌───┴───┐
↓       ↓
Phase 3  Phase 5
(Feedly) (URL Shortener)
    ↓       │
Phase 4 ←───┘
(Curation)
    ↓
Phase 6 (BOCCO Integration)
    ↓
Phase 7 (Admin Panel)
    ↓
Phase 8 (Testing)
    ↓
Phase 9 (Deployment)
    ↓
Phase 10 (Documentation)
```

## Time Estimates

| Phase | Hours |
|-------|-------|
| Phase 1: Setup | 2h |
| Phase 2: DB Foundation | 2h |
| Phase 3: Feedly Integration | 4h |
| Phase 4: Curation Engine | 4h |
| Phase 5: URL Shortener | 1h |
| Phase 6: BOCCO Integration | 3h |
| Phase 7: Admin Panel | 6h |
| Phase 8: Testing | 4h |
| Phase 9: Deployment | 2h |
| Phase 10: Documentation | 2h |
| **Total** | **~30h** |
