# CreatorHub Entity Relationship Diagram

This file documents the relationships represented by the project's SQL schema files. The Mermaid diagram is a convenient source-controlled overview; it does **not** replace the course requirement to export an ERD from pgAdmin.

```mermaid
erDiagram
    USERS ||--o{ ORGANIZATIONS : creates
    USERS ||--o{ WORKSPACE_MEMBERS : joins
    ORGANIZATIONS ||--o{ WORKSPACES : owns
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : has
    WORKSPACES ||--o{ PROJECTS : contains
    USERS ||--o{ PROJECTS : creates
    WORKSPACES ||--o{ CONTENT_ITEMS : contains
    PROJECTS o|--o{ CONTENT_ITEMS : organizes
    USERS ||--o{ CONTENT_ITEMS : creates
    WORKSPACES ||--o{ TASKS : contains
    PROJECTS o|--o{ TASKS : relates_to
    CONTENT_ITEMS o|--o{ TASKS : relates_to
    USERS o|--o{ TASKS : assigned_to
    USERS ||--o{ TASKS : creates
    WORKSPACES ||--o{ COMMENTS : contains
    USERS ||--o{ COMMENTS : writes
    PROJECTS o|--o{ COMMENTS : receives
    CONTENT_ITEMS o|--o{ COMMENTS : receives
    TASKS o|--o{ COMMENTS : receives
    CONTENT_ITEMS ||--o{ CONTENT_HISTORY : records
    USERS ||--o{ CONTENT_HISTORY : changes
    CONTENT_ITEMS ||--o{ CONTENT_PLATFORMS : publishes_on

    USERS {
        int user_id PK
        varchar first_name
        varchar last_name
        varchar email UK
        varchar password_hash
        varchar global_role
        timestamp created_at
        timestamp updated_at
    }
    ORGANIZATIONS {
        int organization_id PK
        varchar organization_name
        int created_by FK
        timestamp created_at
    }
    WORKSPACES {
        int workspace_id PK
        int organization_id FK
        varchar workspace_name
        varchar workspace_type
        timestamp created_at
    }
    WORKSPACE_MEMBERS {
        int membership_id PK
        int workspace_id FK
        int user_id FK
        varchar workspace_role
        timestamp joined_at
    }
    PROJECTS {
        int project_id PK
        int workspace_id FK
        varchar project_name
        text description
        varchar project_status
        date start_date
        date target_date
        int created_by FK
        timestamp created_at
        timestamp updated_at
    }
    CONTENT_ITEMS {
        int content_id PK
        int workspace_id FK
        int project_id FK
        varchar title
        text description
        varchar content_type
        varchar content_status
        date due_date
        timestamp scheduled_at
        timestamp published_at
        int created_by FK
        timestamp created_at
        timestamp updated_at
    }
    TASKS {
        int task_id PK
        int workspace_id FK
        int project_id FK
        int content_id FK
        int assigned_to FK
        varchar task_title
        text description
        varchar task_status
        varchar priority
        date due_date
        int created_by FK
        timestamp created_at
        timestamp updated_at
    }
    COMMENTS {
        int comment_id PK
        int workspace_id FK
        int project_id FK
        int content_id FK
        int task_id FK
        int user_id FK
        text comment_text
        timestamp created_at
        timestamp updated_at
    }
    CONTENT_HISTORY {
        int history_id PK
        int content_id FK
        int changed_by FK
        text change_description
        varchar previous_status
        varchar new_status
        timestamp changed_at
    }
    CONTENT_PLATFORMS {
        int platform_id PK
        int content_id FK
        varchar platform_name
        varchar platform_url
        varchar publishing_status
        timestamp published_at
        timestamp created_at
    }
```

## Relationship notes

- A user can join multiple workspaces through `workspace_members`; each workspace/user pair is unique.
- An organization can have multiple workspaces. An organization workspace references its organization; a personal workspace can have a null `organization_id`.
- Projects and content items belong to a workspace. A content item may optionally be associated with a project in the same workspace.
- A task belongs to a workspace and must be associated with a project, a content item, or both. Composite foreign keys keep the linked project/content item in the same workspace.
- A comment belongs to a workspace and may target a project, content item, or task. The schema requires at least one target reference.
- Content history and publishing-platform records belong to a content item.
- Deletion behavior is defined in the SQL files. For example, deleting a workspace cascades to its workspace-owned records; deleting an assigned user sets `tasks.assigned_to` to null.

## Export the required ERD from pgAdmin

1. Open pgAdmin and connect to the PostgreSQL database used by the deployed CreatorHub application.
2. Expand **Servers → your server → Databases → your CreatorHub database → Schemas → public → Tables**.
3. Open the ERD tool for the database (in pgAdmin, use **Tools → ERD Tool**; menu placement can vary by pgAdmin version).
4. Add the application tables: `users`, `organizations`, `workspaces`, `workspace_members`, `projects`, `content_items`, `tasks`, `comments`, `content_history`, and `content_platforms`.
5. Arrange the tables so the foreign-key relationships are readable. Confirm that the displayed relationships match the actual database constraints.
6. Save the ERD project if desired, then use the ERD tool's export option to export an image or PDF.
7. Add the exported file to the project (for example, `database/creatorhub-erd.png` or `database/creatorhub-erd.pdf`) and include it with the course submission.

Use the deployed database's actual table structure as the source of truth. If the ERD tool shows a relationship that differs from this Markdown diagram, investigate the live schema rather than changing the database just to match the drawing.