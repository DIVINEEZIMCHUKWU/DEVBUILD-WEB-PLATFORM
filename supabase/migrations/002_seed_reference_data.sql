-- DevGuild — Reference Seed Data ONLY
-- Migration: 002_seed_reference_data.sql
--
-- Contains ONLY neutral taxonomy and platform configuration defaults:
--   - 12 Skill categories and technical skills directory
--   - 14 Community discussion categories
--   - Default platform settings and feature flags
--
-- ZERO mandatory institutions, ZERO fake users, ZERO fake projects, ZERO fake discussions.

-- Default Platform Settings
INSERT INTO public.platform_settings (key, value) VALUES
  ('platform_name', 'DevGuild'),
  ('tagline', 'Build Together. Grow Together.'),
  ('primary_color', '#1877F2'),
  ('accent_color', '#F27A21'),
  ('registration_open', 'true'),
  ('institution_verification_enabled', 'true'),
  ('maintenance_mode', 'false'),
  ('announcement_banner', ''),
  ('terms_version', '2026-12-01'),
  ('privacy_version', '2026-12-01'),
  ('guidelines_version', '2026-12-01')
ON CONFLICT (key) DO NOTHING;

-- Feature Flags
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('developer_discovery', true, 'Authenticated member search and connections'),
  ('project_workspaces', true, 'Private project workspaces with Kanban tasks and milestones'),
  ('direct_messaging', true, 'One-to-one private messaging'),
  ('group_conversations', true, 'General multi-member group rooms'),
  ('community_discussions', true, 'Community-wide technical discussions'),
  ('code_reviews', true, 'Peer code review request system'),
  ('public_showcase', true, 'Public gallery for approved completed projects'),
  ('assistant_widget', true, 'Homepage DevGuild Assistant powered by Gemini')
ON CONFLICT (key) DO NOTHING;

-- Discussion Categories (14 official categories)
INSERT INTO public.discussion_categories (name, slug, sort_order) VALUES
  ('General Discussion', 'general-discussion', 1),
  ('Project Ideas', 'project-ideas', 2),
  ('Technical Help', 'technical-help', 3),
  ('Frontend Development', 'frontend-development', 4),
  ('Backend Development', 'backend-development', 5),
  ('UI/UX and Product Design', 'ui-ux-and-product-design', 6),
  ('AI and Vibe Coding', 'ai-and-vibe-coding', 7),
  ('Career and Opportunities', 'career-and-opportunities', 8),
  ('Learning Resources', 'learning-resources', 9),
  ('Cybersecurity', 'cybersecurity', 10),
  ('Data Science', 'data-science', 11),
  ('Project Feedback', 'project-feedback', 12),
  ('Open Source', 'open-source', 13),
  ('Other', 'other', 14)
ON CONFLICT (slug) DO NOTHING;

-- Skill Categories (12 official categories)
INSERT INTO public.skill_categories (name, slug, description, sort_order) VALUES
  ('Frontend Development', 'frontend-development', 'Client-side engineering, UI frameworks, accessibility and architecture.', 1),
  ('Backend Development', 'backend-development', 'Server-side runtimes, APIs, authentication and distributed architecture.', 2),
  ('Product Design and UI/UX', 'product-design-and-ui-ux', 'User research, wireframing, prototyping and design systems.', 3),
  ('Database and Data Engineering', 'database-and-data-engineering', 'Relational and NoSQL databases, modelling and data pipelines.', 4),
  ('AI-Assisted Development and Vibe Coding', 'ai-assisted-development', 'Modern AI-assisted engineering workflows and LLM integration.', 5),
  ('Quality Assurance and Testing', 'quality-assurance-and-testing', 'Manual QA, test automation, E2E frameworks and performance testing.', 6),
  ('DevOps, Cloud and Deployment', 'devops-cloud-and-deployment', 'CI/CD pipelines, containers, cloud platforms and infrastructure.', 7),
  ('Cybersecurity', 'cybersecurity', 'Application security, auditing, secure authentication and pentesting.', 8),
  ('Mobile Development', 'mobile-development', 'Native and cross-platform mobile applications.', 9),
  ('Product and Project Management', 'product-and-project-management', 'Delivery planning, agile facilitation, analysis and product strategy.', 10),
  ('Data Science and Analytics', 'data-science-and-analytics', 'Data analysis, statistics, BI dashboards and machine learning.', 11),
  ('Technical Communication and Growth', 'technical-communication-and-growth', 'Documentation, developer relations and product growth.', 12)
ON CONFLICT (slug) DO NOTHING;

-- Core Skills Seed (referencing categories by slug)
WITH skill_map(cat_slug, skill_name, skill_slug) AS (
  VALUES
    ('frontend-development', 'HTML', 'html'),
    ('frontend-development', 'CSS', 'css'),
    ('frontend-development', 'JavaScript', 'javascript'),
    ('frontend-development', 'TypeScript', 'typescript'),
    ('frontend-development', 'React', 'react'),
    ('frontend-development', 'Next.js', 'next-js'),
    ('frontend-development', 'Vue.js', 'vue-js'),
    ('frontend-development', 'Angular', 'angular'),
    ('frontend-development', 'Tailwind CSS', 'tailwind-css'),
    ('frontend-development', 'Responsive Design', 'responsive-design'),
    ('frontend-development', 'Accessibility', 'accessibility'),
    ('frontend-development', 'Frontend Architecture', 'frontend-architecture'),
    ('backend-development', 'Node.js', 'node-js'),
    ('backend-development', 'Express.js', 'express-js'),
    ('backend-development', 'Python', 'python'),
    ('backend-development', 'Django', 'django'),
    ('backend-development', 'FastAPI', 'fastapi'),
    ('backend-development', 'PHP', 'php'),
    ('backend-development', 'Laravel', 'laravel'),
    ('backend-development', 'Java', 'java'),
    ('backend-development', 'Spring Boot', 'spring-boot'),
    ('backend-development', 'C#', 'c-sharp'),
    ('backend-development', '.NET', 'dot-net'),
    ('backend-development', 'REST APIs', 'rest-apis'),
    ('backend-development', 'GraphQL', 'graphql'),
    ('backend-development', 'Authentication', 'authentication'),
    ('backend-development', 'API Architecture', 'api-architecture'),
    ('product-design-and-ui-ux', 'Product Designer', 'product-designer'),
    ('product-design-and-ui-ux', 'UI Designer', 'ui-designer'),
    ('product-design-and-ui-ux', 'UX Designer', 'ux-designer'),
    ('product-design-and-ui-ux', 'UX Researcher', 'ux-researcher'),
    ('product-design-and-ui-ux', 'Interaction Designer', 'interaction-designer'),
    ('product-design-and-ui-ux', 'Design Systems Specialist', 'design-systems-specialist'),
    ('product-design-and-ui-ux', 'Wireframing', 'wireframing'),
    ('product-design-and-ui-ux', 'Prototyping', 'prototyping'),
    ('product-design-and-ui-ux', 'Figma', 'figma'),
    ('product-design-and-ui-ux', 'Usability Testing', 'usability-testing'),
    ('database-and-data-engineering', 'SQL', 'sql'),
    ('database-and-data-engineering', 'PostgreSQL', 'postgresql'),
    ('database-and-data-engineering', 'MySQL', 'mysql'),
    ('database-and-data-engineering', 'MongoDB', 'mongodb'),
    ('database-and-data-engineering', 'Supabase', 'supabase'),
    ('database-and-data-engineering', 'Database Architecture', 'database-architecture'),
    ('database-and-data-engineering', 'Data Modelling', 'data-modelling'),
    ('database-and-data-engineering', 'Data Pipelines', 'data-pipelines'),
    ('database-and-data-engineering', 'Database Administration', 'database-administration'),
    ('ai-assisted-development', 'Vibe-Coder', 'vibe-coder'),
    ('ai-assisted-development', 'AI-Assisted Developer', 'ai-assisted-developer'),
    ('ai-assisted-development', 'LLM Integration Specialist', 'llm-integration-specialist'),
    ('ai-assisted-development', 'Prompt Engineering', 'prompt-engineering'),
    ('ai-assisted-development', 'AI Workflow Developer', 'ai-workflow-developer'),
    ('quality-assurance-and-testing', 'Manual QA', 'manual-qa'),
    ('quality-assurance-and-testing', 'Automation Testing', 'automation-testing'),
    ('quality-assurance-and-testing', 'API Testing', 'api-testing'),
    ('quality-assurance-and-testing', 'Playwright', 'playwright'),
    ('quality-assurance-and-testing', 'Cypress', 'cypress'),
    ('quality-assurance-and-testing', 'Unit Testing', 'unit-testing'),
    ('quality-assurance-and-testing', 'Integration Testing', 'integration-testing'),
    ('quality-assurance-and-testing', 'Performance Testing', 'performance-testing'),
    ('devops-cloud-and-deployment', 'Git', 'git'),
    ('devops-cloud-and-deployment', 'GitHub', 'github'),
    ('devops-cloud-and-deployment', 'Docker', 'docker'),
    ('devops-cloud-and-deployment', 'Kubernetes', 'kubernetes'),
    ('devops-cloud-and-deployment', 'CI/CD', 'ci-cd'),
    ('devops-cloud-and-deployment', 'Linux', 'linux'),
    ('devops-cloud-and-deployment', 'AWS', 'aws'),
    ('devops-cloud-and-deployment', 'Azure', 'azure'),
    ('devops-cloud-and-deployment', 'Google Cloud', 'google-cloud'),
    ('devops-cloud-and-deployment', 'Vercel', 'vercel'),
    ('devops-cloud-and-deployment', 'Netlify', 'netlify'),
    ('cybersecurity', 'Application Security', 'application-security'),
    ('cybersecurity', 'Web Security', 'web-security'),
    ('cybersecurity', 'Penetration Testing', 'penetration-testing'),
    ('cybersecurity', 'Security Auditing', 'security-auditing'),
    ('cybersecurity', 'Secure Authentication', 'secure-authentication'),
    ('cybersecurity', 'Network Security', 'network-security'),
    ('cybersecurity', 'Vulnerability Assessment', 'vulnerability-assessment'),
    ('mobile-development', 'React Native', 'react-native'),
    ('mobile-development', 'Flutter', 'flutter'),
    ('mobile-development', 'Kotlin', 'kotlin'),
    ('mobile-development', 'Swift', 'swift'),
    ('mobile-development', 'Android Development', 'android-development'),
    ('mobile-development', 'iOS Development', 'ios-development'),
    ('mobile-development', 'Cross-Platform Development', 'cross-platform-development'),
    ('product-and-project-management', 'Product Manager', 'product-manager'),
    ('product-and-project-management', 'Project Manager', 'project-manager'),
    ('product-and-project-management', 'Scrum Master', 'scrum-master'),
    ('product-and-project-management', 'Business Analyst', 'business-analyst'),
    ('product-and-project-management', 'Product Researcher', 'product-researcher'),
    ('product-and-project-management', 'Technical Project Coordinator', 'technical-project-coordinator'),
    ('data-science-and-analytics', 'Python Data Analysis', 'python-data-analysis'),
    ('data-science-and-analytics', 'SQL Analytics', 'sql-analytics'),
    ('data-science-and-analytics', 'Power BI', 'power-bi'),
    ('data-science-and-analytics', 'Tableau', 'tableau'),
    ('data-science-and-analytics', 'Machine Learning', 'machine-learning'),
    ('data-science-and-analytics', 'Data Visualisation', 'data-visualisation'),
    ('data-science-and-analytics', 'Statistics', 'statistics'),
    ('technical-communication-and-growth', 'Technical Writing', 'technical-writing'),
    ('technical-communication-and-growth', 'API Documentation', 'api-documentation'),
    ('technical-communication-and-growth', 'Developer Relations', 'developer-relations'),
    ('technical-communication-and-growth', 'Technical Content Creation', 'technical-content-creation'),
    ('technical-communication-and-growth', 'Product Growth', 'product-growth')
)
INSERT INTO public.skills (category_id, name, slug)
SELECT c.id, m.skill_name, m.skill_slug
FROM skill_map m
JOIN public.skill_categories c ON c.slug = m.cat_slug
ON CONFLICT (slug) DO NOTHING;
