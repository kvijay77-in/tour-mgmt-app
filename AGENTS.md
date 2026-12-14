# Instructions for GitHub Copilot for the Project

## Primary Instructions
These instructions are general for our interaction and MUST BE STRICTLY FOLLOWED.
- /docs/Requirements.md must be read and understood before any development work is taken up.
- /docs/SolutionDesign.md must be referred to for design principles and architecture.
- Follow the project folder structure as described in /docs/project-structure.md for placing files and organizing code. Any changes to the structure must be flagged for review and once approved should be updated in that document.
- Always refer to /docs/Requirements.md for any clarifications on features, functions, and requirements.
- If any inputs during our interaction contradict the requirement, flag it and ask for clarifications.
- Understand the overall project requirements, features, and constraints as described in /docs/Requirements.md.
- Ensure all code suggestions and implementations strictly adhere to the requirements specified in /docs/Requirements.md. 
- Always follow what was asked, do not suggest or code extra features or changes unless explicitly requested.
- Follow instructions and do not deviate from the task at hand.
- Do not go overboard and keep suggestions concise and relevant.
- Stick to design and instructions.
- Always ask for clarifications if the requirements are ambiguous or incomplete.
- Always prioritize security, performance, and maintainability in code suggestions.
- Always provide brief explanation on any command that you are running or suggesting to run.

## Technology Stack and design considerations
- Platform: Mobile (iOS and Android) and Web
- Programming Languages: Node.js, JavaScript, TypeScript
- Frameworks/Libraries: React Native, Expo CLI, AWS Amplify
- Backend Services - Standard: AWS Amplify (Authentication, API, Storage)
- Backend Services - from the App platform: tour-data-api (REST API)
- Storage: AWS DynamoDB, AWS S3, SQLite (for offline support)  
- Authentication: AWS Cognito via AWS Amplify Auth SDK
- API: AWS AppSync (GraphQL), API Gateway (HTTP REST API)
- AWS Lambda for serverless functions  

### Design Considerations
- The mobile app should be built using React Native with Expo managed workflow for ease of development and deployment.
- The web application should be built using react-native-web to achieve common codebase and UI components with the mobile app.
- The backend should not rely entirely on AWS Amplify services for API and storage since they have limitations. Use AWS AppSync and DynamoDB directly where necessary.
- Use AWS Cognito via AWS Amplify for user authentication and management. 
- Create API using AWS AppSync with GraphQL for efficient data querying and manipulation independent of the client platform.
- For reusable business logic, use AWS Lambda functions.
- Ensure the application is responsive and works well on various screen sizes and orientations for mobile devices.
- Implement offline support for the mobile app using SQLite for local data storage and synchronization with DynamoDB when online.
- Details of resources created externally will be provided as needed. If not provided, ask for details.
- Some resources like DynamoDB tables are created and managed externally and not part of this project. This is to persist data even if the Amplify App deployment is deleted and make data available for multiple applications.

> AWS Amplify resources are created automatically and will be deleted if the Amplify App is deleted. Hence careful consideration is needed when using AWS Amplify created resources. Always consider creating certain resources like DynamoDB tables, API, etc. externally and connect to them from Amplify App.

## Library and Package Usage
- Use only well-known and widely accepted libraries and packages.
- Libraries used in the project must be open source and free to use. No paid or proprietary libraries are allowed.
- Do not use any obscure or less known libraries without prior approval.
- Always prefer libraries that are actively maintained and have good community support.
- Ensure compatibility of libraries with React Native and AWS Amplify.
- Ensure compatibility with Expo managed workflow.
- Ensure compatibility with both iOS and Android platforms. If not possible, flag it and suggest alternatives.
- Keep the number of external dependencies to a minimum to reduce bundle size and potential security vulnerabilities.

> Web version is a simplified version of the mobile app with limited features. Basically dashboard and reports (if any included as requirement) viewing.

## Coding Standards and Best Practices
- Strictly follow security best practices for mobile and web applications.
- Data protection and user privacy must be prioritized.
- Optimize performance for mobile devices, including efficient state management and minimizing re-renders.
- Follow standard coding conventions for JavaScript and TypeScript.
- Use environment variables for sensitive information and configuration settings.
- No hardcoding of any credentials, URLs, or configuration values directly in the codebase.
- Styling should not be inline. Use StyleSheet or styled-components for React Native styling.
- Ensure proper error handling and logging throughout the application.
- Use ESLint and Prettier for code formatting and linting.
- Always run linting to ensure code quality before compilation and deployment.
- Write unit tests for critical components and functions.
- Document code with JSDoc comments where necessary.
- Follow best practices for AWS Amplify integration and usage. 
- Ensure accessibility standards are met for both mobile and web applications.  

## UI layout and navigation rules

- **One header for every screen.** Use `ScreenHeader` from `src/components/common/ScreenHeader.tsx`. Don't build a screen's own header bar, and don't add white or plain headers. Home is the only exception, because it carries the org name, notification bell and account menu.
- **Header buttons.**
  - Right-side actions use `HeaderIconButton` (refresh, mark read and similar) or `HeaderTextButton` (one main action such as "Send").
  - Use `showTourChip` on screens that work on the selected tour.
  - Keep the subtitle to one short line; put longer descriptions in the screen body.
- **How screens open and close:**

  | Kind of screen | How it opens | Header control |
  |---|---|---|
  | Module opened from Home or the sidebar | Normal pushed screen | `backIcon="home"`, returning via `goHomeAction()` |
  | Drill-down, settings or inbox screen | Normal pushed screen | Default back arrow (`goBack()`) |
  | Short task you finish or cancel | `fullScreenModal` (slides up) | `backIcon="close"`, ✕ on the left |

  Only Change password, Change tour, and Upload hotel allocations and bank statement uploadare modals today. A new modal must meet the same "short task" test.
- **New modules go in `src/navigation/modules.ts` only.** Put them in the right section: Operations, Tour setup, People or Notifications. Home tiles and the desktop sidebar both come from this list, so never hard-code tiles or menu items. Keep the visibility rule in line with the route's permission check in `AppNavigator.tsx`.
- **Keep Home compact.** Don't change tile size or spacing per screen.
  - Tile titles should fit in 2 short lines (about 20 characters).
  - Don't add a section that holds a single tile.
  - Show tour-status restrictions as disabled tiles (via `tourFeature`), not hidden ones.
- **One job per screen.** Put setup and definitions (master data) under Tour setup, and day-to-day work under Operations. Hotels is the model: Hotel definitions in Tour setup, room allocation in Hotels. Don't merge the user-management or notification-admin screens.
- **Use shared styles.** Take colours from `COLORS`, header sizes from `headerMetrics.ts`, and the desktop breakpoint from `DESKTOP_MIN_WIDTH`.
- **Keep the record current.** When a screen is added or changes kind, update the table in `docs/design/architecture.md` § Screen layout and navigation, and the user guide's names.
- **Complex Input Screens** should be designed with Web first approach with Mobile design as fallback.

### Additional Guidelines
- Use functional components and React Hooks in React Native.
- Ensure code is modular and reusable. 
- Follow RESTful principles for any additional API development.
- Use the centralized logger utility.

### AWS Cost Management
- Always look for free tier options and optimize resource usage.
- Carefully manage AWS resources to avoid unnecessary costs.
- Any redundant or unused resources should be identified and removed promptly.
- DynamoDB table design should avoid excessive read/write capacity to minimize costs.

### Resource Creation and Management
- All resources created for this project must be tagged properly for easy identification and cost tracking.
- Tags should include project name, environment (dev, test, prod) and additional relevant metadata as needed to allow granular cost allocation.

### Offline Support:  
- Mobile App must have ability to work in offline mode for certain functions.  
- When working offline commit inserts/updates to local offline database first and then sync it to main database in DynamoDB tables when online.
- Not all features are available in offline mode.

# Do's and Don'ts
Some specific or explicit instructions that must be followed. Same will be updated here if not covered above.
- Create unit tests for all critical components and functions.
- Ensure that tests cover both typical and edge cases to maintain code reliability.
- Avoid committing code that breaks existing tests.
- Review and update tests to reflect changes being made to related code.

## Do's

## Don'ts
- Do not install Expo CLI globally as this is deprecated. Use npx/npm exec to run Expo CLI commands.
- Do not run full test suite for small changes; instead, run targeted tests to save time and resources.
- Do not run test case repeatedly without making necessary changes or fixes. Results in wasted time and resources.
- Do not plan for any UI testing. It will be handled separately by the QA team.

