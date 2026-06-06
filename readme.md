# WeTalk Project Description

## Project Overview
WeTalk is a modern, feature-rich social media platform designed to foster real-time connection and content discovery. Built with a "user-first" philosophy, it combines the best elements of short-form video, ephemeral stories, and classic social networking into a single, cohesive application. Whether sharing life's moments through stories, discovering trends via shorts, or chatting with friends, WeTalk offers a premium, responsive experience.

✨ Core Features
WeTalk provides a comprehensive suite of social features:

📱 Immersive Feed: A dynamic home feed that keeps you updated with posts and content from people you follow.
🎬 Shorts: A TikTok-style full-screen video experience for consuming endless entertaining short-form videos.
📖 Stories: Share ephemeral photos and videos that disappear after 24 hours, perfect for daily updates.
🔍 Explore: A global discovery engine to find new users, trending posts, and popular media tailored to your interests.
💬 Real-Time Messaging: Instant messaging capabilities with a modern chat interface to stay connected with friends.
🔔 Smart Notifications: Stay in the loop with real-time alerts for likes, comments, follows, and mentions.
👤 Comprehensive Profiles: Rich user profiles showcasing posts, media galleries, follower networks, and bio details.
🔐 Secure Authentication: Robust signup and login flows with password recovery protections.
🛠️ Technical Architecture (Under the Hood)
WeTalk leverages a cutting-edge full-stack architecture optimized for performance, scalability, and developer experience.

Frontend (Client-Side)
Framework: React 19 with Vite for lightning-fast development and build performance.
Styling: Tailwind CSS for a completely custom, responsive design system.
Animations: Framer Motion for fluid micro-interactions and page transitions.
State Management: TanStack Query (React Query) for efficient server state synchronization and caching.
Icons: Lucide React for a clean, consistent iconography set.
Routing: React Router DOM v7 for seamless client-side navigation.
Backend (Server-Side)
API Framework: FastAPI (Python) offering high performance and automatic OpenAPI documentation.
Database: MongoDB (NoSQL) accessed via Beanie ODM for flexible data modeling.
Task Queue: Celery with Redis for handling background jobs (e.g., video processing, cleanup tasks).
Media Storage: Cloudinary for optimized image and video hosting/streaming.
Real-time Communication: WebSocket integration for instant messaging feature support.
Deployment & Infrastructure
Hybrid Cloud Strategy:
Vercel for the frontend application and API producer.
Koyeb for heavy background workers and beat schedulers.
🎨 User Experience (UX) Design
The WeTalk interface is built on three core design pillars:

Premium Aesthetics: Moving away from generic flat designs, WeTalk employs glassmorphism, subtle gradients, and a refined color palette to create a high-end feel.
Responsiveness: A mobile-first approach ensures the application looks and performs perfectly on devices of all sizes, from large desktops to smartphones.
Dynamic Interactivity: Every interaction provides feedback. Buttons react to clicks, pages transition smoothly, and loading states are handled gracefully, making the app feel "alive" and responsive.


## Architecture & Diagrams

The following diagrams illustrate the core structure, flows, and lifecycles of the Aura (formerly WeTalk) platform.

### 1. Use Case Diagram
This diagram outlines the primary interactions available to the user within the platform's current scope.

```mermaid
flowchart LR
    User([User])

    subgraph Authentication
        UC1(Sign Up)
        UC2(Log In)
        UC3(Verify Email)
    end

    subgraph Core
        UC4(Chronicle Post)
        UC5(Share Story)
        UC6(View Feed)
    end

    subgraph Interactions
        UC7(Like Content)
        UC8(Follow User)
        UC9(Send Message)
        UC10(View Notifications)
    end

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5
    User --> UC6
    User --> UC7
    User --> UC8
    User --> UC9
    User --> UC10
```

### 2. Activity Diagrams
These diagrams map out the step-by-step flows for the primary content creation features.

#### Post Creation ("Chronicle Post")
```mermaid
flowchart TD
    Start([Start]) --> ClickCreate[Click 'Create' FAB]
    ClickCreate --> SelectPost[Select 'Chronicle Post']
    SelectPost --> InputContent[Input Text & Select Media]
    InputContent --> HasMedia{Has Media?}

    HasMedia -- Yes --> UploadMedia[Upload Media to Cloudinary]
    UploadMedia --> MediaSuccess{Upload Success?}
    MediaSuccess -- No --> ShowError[Show Error Message]
    ShowError --> InputContent
    MediaSuccess -- Yes --> SubmitPost[Submit Post Data to Backend]

    HasMedia -- No --> SubmitPost

    SubmitPost --> ValidatePost[Backend Validates Data]
    ValidatePost --> SaveDB[Save Post to Database]
    SaveDB --> TriggerNotifs[Trigger Follower Notifications]
    TriggerNotifs --> UpdateUI[Optimistic UI Update & Feed Refresh]
    UpdateUI --> End([End])
```

#### Story Creation ("Share Story")
```mermaid
flowchart TD
    Start([Start]) --> ClickCreate[Click 'Create' FAB]
    ClickCreate --> SelectStory[Select 'Share Story']
    SelectStory --> InputMedia[Capture or Select Photo/Video]
    InputMedia --> PreviewStory[Preview Media]
    PreviewStory --> UploadMedia[Upload Media to Cloudinary]

    UploadMedia --> SubmitStory[Submit Story Media URL to Backend]
    SubmitStory --> ValidateStory[Backend Validates Asset]
    ValidateStory --> SetExpiration[System Sets 24h Expiration Timer]
    SetExpiration --> SaveDB[Save Story to Database]
    SaveDB --> UpdateUI[Update Story Highlights Ring in UI]
    UpdateUI --> End([End])
```

### 3. Sequence Diagrams
These diagrams display the interactions across the tech stack for content creation.

#### Post Creation Flow
```mermaid
sequenceDiagram
    actor User
    participant Client as Frontend (React)
    participant Cloudinary as Cloudinary API
    participant Server as Backend (FastAPI)
    participant DB as MongoDB

    User->>Client: Compose Post & Click Submit
    activate Client

    opt Has Media Attached
        Client->>Cloudinary: Upload File (Image/Video)
        activate Cloudinary
        Cloudinary-->>Client: Return Asset URL & Metadata
        deactivate Cloudinary
    end

    Client->>Server: POST /api/posts/ (Content + Media URLs)
    activate Server
    Server->>Server: Validate JWT & Payload
    Server->>DB: Insert Post Document
    activate DB
    DB-->>Server: Return Created Post ID
    deactivate DB
    Server-->>Client: 201 Created (Post Data)
    deactivate Server

    Client-->>User: Display Post in Feed
    deactivate Client
```

#### Story Creation Flow
```mermaid
sequenceDiagram
    actor User
    participant Client as Frontend (React)
    participant Cloudinary as Cloudinary API
    participant Server as Backend (FastAPI)
    participant DB as MongoDB

    User->>Client: Select Media & Click 'Share Story'
    activate Client

    Client->>Cloudinary: Upload File
    activate Cloudinary
    Cloudinary-->>Client: Return Secure Media URL
    deactivate Cloudinary

    Client->>Server: POST /api/stories/ (Media URL)
    activate Server
    Server->>Server: Validate JWT
    Server->>DB: Insert Story (with createdAt)
    activate DB
    DB-->>Server: Return Story ID
    deactivate DB

    Server-->>Client: 201 Created (Story Data)
    deactivate Server

    Client-->>User: Refresh Stories Ring UI
    deactivate Client
```

### 4. Class Diagram
This diagram outlines the core business entities and their relationships.

```mermaid
classDiagram
    class User {
        +ObjectId _id
        +String username
        +String email
        +String password_hash
        +Boolean is_verified
        +Profile profile
        +DateTime created_at
        +login()
        +logout()
    }
    class Post {
        +ObjectId _id
        +ObjectId author_id
        +String content
        +List~Media~ media
        +Int likes_count
        +Int comments_count
        +DateTime created_at
    }
    class Story {
        +ObjectId _id
        +ObjectId author_id
        +String media_url
        +String media_type
        +DateTime created_at
        +DateTime expires_at
        +Boolean is_active
    }
    class Message {
        +ObjectId _id
        +ObjectId sender_id
        +ObjectId receiver_id
        +String content
        +DateTime sent_at
        +Boolean is_read
    }
    class Notification {
        +ObjectId _id
        +ObjectId user_id
        +String type
        +ObjectId reference_id
        +Boolean is_read
        +DateTime created_at
    }

    User "1" -- "0..*" Post : creates
    User "1" -- "0..*" Story : shares
    User "1" -- "0..*" Message : sends / receives
    User "1" -- "0..*" Notification : receives
```

### 5. State Diagrams
These diagrams illustrate the lifecycle states of critical domain models.

#### User Account Lifecycle
```mermaid
stateDiagram-v2
    [*] --> Unverified : Registration
    Unverified --> Verified : Email Verification Complete
    Verified --> Active : User Authenticates (Login)
    Active --> Inactive : Session Timeout / Logout
    Inactive --> Active : User Authenticates (Login)
    Active --> Deleted : User Deletes Account
    Deleted --> [*]
```

#### Post Lifecycle
```mermaid
stateDiagram-v2
    [*] --> Composing : User Clicks 'Chronicle Post'
    Composing --> Published : Validation & Save Success
    Published --> Deleted : User Removes Post
    Deleted --> [*]
```

#### Story Lifecycle
```mermaid
stateDiagram-v2
    [*] --> Capturing : User Clicks 'Share Story'
    Capturing --> Uploading : Media Confirmed
    Uploading --> Active : Upload & Save Success
    Active --> Expired : 24 Hours Elapsed
    Active --> Deleted : User Removes Story Prematurely
    Expired --> [*]
    Deleted --> [*]
```
