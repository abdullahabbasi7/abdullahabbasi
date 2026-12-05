// All portfolio content lives here. Edit this file to update the site.

export const PROFILE = {
  name: "Abdullah Iftikhar Abbasi",
  short: "ABDULLAH ABBASI",
  role: "AI / Machine Learning Engineer",
  focus: "NLP, LLM agents and full-stack AI applications",
  location: "Islamabad, Pakistan",
  email: "abdullahabbasiabb@gmail.com",
  phone: "+92 332 5488992",
  github: "https://github.com/abdullahabbasi7",
  linkedin: "https://www.linkedin.com/in/%E1%B4%80%CA%99%E1%B4%85%E1%B4%9C%CA%9F%CA%9F%E1%B4%80%CA%9C-%E1%B4%80%CA%99%CA%99%E1%B4%80%EA%9C%B1%C9%AA-628bb6293/",
  cv: "assets/Abdullah_Abbasi_CV.pdf",
  summary: "Final-year BS Artificial Intelligence student at SZABIST Islamabad who turns ML models into working, tested software. I built a bilingual English / Roman Urdu NLP inquiry reader for a multi-tenant SaaS platform and a four-agent LangGraph pipeline that writes investment memos, using Python, FastAPI, React, PostgreSQL and Docker.",
};

// Top-right attribute bars (out of 10). Self-assessed: change freely.
export const STATS = [
  { id: "nlp", label: "NLP & ML", value: 9 },
  { id: "llm", label: "LLM AGENTS", value: 8 },
  { id: "full", label: "FULL-STACK AI", value: 8 },
  { id: "cv", label: "COMP VISION", value: 6 },
  { id: "ops", label: "DEVOPS / TEST", value: 7 },
];

// Six wedges of the skill wheel. `boost` lists which stat bars light up amber on hover.
export const SKILLS = [
  { id: "nlp", name: "NLP & Machine Learning", short: "NLP & ML",
    tools: ["Scikit-learn", "PyTorch", "TensorFlow", "NER / BIO tagging"], boost: ["nlp"],
    caption: "Reading bilingual inquiries and tagging what matters: event, date, venue, dishes." },
  { id: "llm", name: "LLMs & Multi-Agent Pipelines", short: "LLM agents",
    tools: ["LangGraph", "LangChain", "Ollama", "Groq", "ChromaDB"], boost: ["llm"],
    caption: "Four agents, one memo: analyst, market scout, valuation and synthesis." },
  { id: "cv", name: "Computer Vision", short: "Vision",
    tools: ["YOLOv8", "OpenCV", "Object detection"], boost: ["cv"],
    caption: "Spotting helmets and safety vests, frame by frame." },
  { id: "full", name: "Full-Stack AI & Databases", short: "Full-stack",
    tools: ["FastAPI", "React", "Next.js", "PostgreSQL", "Docker"], boost: ["full", "ops"],
    caption: "Models are only useful once they ship: API, dashboard, database, container." },
  { id: "data", name: "Data Analysis & Visualization", short: "Data",
    tools: ["Pandas", "NumPy", "Matplotlib", "Seaborn", "EDA"], boost: ["nlp", "full"],
    caption: "From a messy table to a chart someone can act on." },
  { id: "core", name: "Core Languages & Testing", short: "Languages",
    tools: ["Python", "TypeScript", "C++", "Java", "SQL", "pytest", "Git"], boost: ["ops", "full"],
    caption: "46 automated tests on PULSE, and every one of them green." },
];

// Zones along the boulevard, in walking order. z is the ring position (metres, walking toward -z).
export const ZONES = [
  { id: "S", kind: "skills", z: -20, gesture: "core", blip: "S", color: "#13858C", name: "Skill plaza",
    title: "Skill plaza", kicker: "Open the wheel",
    caption: "Hold Tab, or press the skill wheel button, to see what I work with." },
  { id: "M1", kind: "mission", z: -42, gesture: "nlp", blip: "M1", color: "#E9A21A", name: "Mission 1: PULSE",
    kicker: "Final year project, team of 3, 2026 to present",
    title: "PULSE",
    caption: "Turning raw bilingual messages into structured bookings, with 98.6% of fields correct.",
    about: "Multi-tenant AI platform for catering and event companies. I built Module 1, the Booking Engine: an NLP reader that turns English and Roman Urdu WhatsApp and email inquiries into booking forms.",
    points: [
      "TF-IDF + logistic regression for event type, and a BIO tagger for date, guest count, venue and dishes.",
      "Multi-tenant base with PostgreSQL row-level security, JWT sign-in, role-based access and Docker deployment.",
    ],
    metrics: [["98.6%", "fields correct on hand-written messages"], ["0.997", "entity F1 on 800 held-out messages"], ["46", "automated tests"]],
    tags: ["Python", "FastAPI", "React", "PostgreSQL", "Scikit-learn", "Docker"],
    links: [["Code on GitHub", "https://github.com/abdullahabbasi7/PULSE"]] },
  { id: "M2", kind: "mission", z: -64, gesture: "llm", blip: "M2", color: "#E9A21A", name: "Mission 2: Real Estate AI",
    kicker: "Personal project, 2026", title: "Real Estate AI",
    caption: "Give it an address, get back an investment memo, for $0 in running costs.",
    about: "A four-agent LangGraph pipeline (analyst, market scout, valuation, synthesis) that turns an address into an investment memo.",
    points: [
      "Full-stack app: FastAPI backend and a Next.js dashboard with Mapbox maps.",
      "Switch between local and cloud LLMs (Ollama or Groq with Llama 3.3 70B), with ChromaDB for vector search.",
    ],
    metrics: [["4", "cooperating agents"], ["$0", "running cost"]],
    tags: ["Python", "LangGraph", "FastAPI", "Next.js", "ChromaDB", "Ollama", "Groq"],
    links: [["Code on GitHub", "https://github.com/abdullahabbasi7/realestate-ai"]] },
  { id: "M3", kind: "mission", z: -86, gesture: "data", blip: "M3", color: "#E9A21A", name: "Mission 3: JobFit",
    kicker: "Machine Learning course project", title: "JobFit, resume skill match",
    caption: "Upload a CV and a job description, get a match score and the skills that are missing.",
    about: "Compares a resume with a job description and rates the candidate as a good or poor fit.",
    points: [
      "NLTK preprocessing (tokenizing, stopwords, lemmatizing), then TF-IDF and logistic regression.",
      "Match score combines skill-gap analysis over a 90+ skill bank, cosine similarity and the model's probability.",
      "A Gradio app reads both PDFs and shows matched and missing skills in one click.",
    ],
    metrics: [["90+", "skills in the skill bank"], ["3", "signals in the score"]],
    tags: ["Python", "Scikit-learn", "NLTK", "TF-IDF", "pypdf", "Gradio"],
    links: [["Code on GitHub", "https://github.com/abdullahabbasi7/RESUME-SCREENING"]] },
  { id: "M4", kind: "mission", z: -108, gesture: "cv", blip: "M4", color: "#E9A21A", name: "Mission 4: PPE detection",
    kicker: "Computer vision project", title: "PPE detection system",
    caption: "Helmet on? Vest on? The model checks every frame.",
    about: "A YOLOv8 model trained to detect helmets and safety vests in images and video.",
    points: ["Gradio app for real-time inference on uploaded images and video.", "OpenCV handles frame reading and drawing the boxes."],
    metrics: [["2", "PPE classes"]],
    tags: ["Python", "YOLOv8", "OpenCV", "Gradio"],
    links: [] },
  { id: "SM", kind: "side", z: -128, gesture: "full", blip: "SM", color: "#E9A21A", name: "Side missions",
    kicker: "Smaller projects", title: "Side missions",
    caption: "Smaller builds that taught me the basics properly.",
    side: [
      { name: "Diabetes detection", text: "Compared Decision Tree and Random Forest classifiers on accuracy, precision and recall.", tags: ["Scikit-learn", "Pandas"] },
      { name: "Cricket analytics", text: "Cleaned and visualized player and team data to surface performance trends.", tags: ["Pandas", "Seaborn"] },
      { name: "Hotel system & tour planner", text: "C++ console applications built with object-oriented design and data structures.", tags: ["C++", "OOP"] },
    ] },
  { id: "XP", kind: "career", z: -163, gesture: "core", blip: "XP", color: "#2F65AE", name: "Safehouse hall",
    kicker: "Experience and education", title: "Career",
    caption: "Internship, a customer-facing job, and a degree finishing in 2027.",
    jobs: [
      { role: "AI/ML Intern", org: "Iqra University", when: "2026", text: "Cleaned and explored an employee dataset with Pandas and Seaborn, charting performance by department and attendance. Built Python management-system apps with OOP, file handling and JSON storage.", link: "https://github.com/abdullahabbasi7/AI-ML-Internship-IQRA-UNI" },
      { role: "Customer Service Representative", org: "Astore.pk (e-commerce)", when: "Jan 2023 to Jul 2023", text: "Resolved customer inquiries and complaints on orders, deliveries and returns." },
    ],
    edu: [
      { role: "BS Artificial Intelligence", org: "SZABIST University, Islamabad", when: "2023 to 2027 (expected)", text: "CGPA 3.29 / 4.00. Coursework: Machine Learning, Deep Learning, Data Structures, OOP, Database Systems." },
      { role: "Intermediate in Computer Science", org: "Islamabad Model College for Boys, I-8/3", when: "2022", text: "70%" },
    ] },
  { id: "C", kind: "contact", z: -181, gesture: "present", blip: "C", color: "#2E8A57", name: "Safehouse lounge",
    kicker: "Get in touch", title: "Direct comms",
    caption: "Open to AI/ML engineering, data science and software engineering roles." },
];

export const PATH = { start: 6, end: -185, halfWidth: 6.6, gateZ: -142, houseFront: -150, partition: -172, houseBack: -190 };

// Optional custom character. Drop a rigged, Draco-compressed (or plain) .glb at models/abdullah.glb
// and name its animation clips like this. Missing clips fall back gracefully.
// Rigged character. models/abdullah.glb is the avatar; models/anims.glb holds Mixamo motion-capture
// clips that are retargeted onto it at load time. To use your own avatar, replace abdullah.glb with any
// humanoid .glb that uses Mixamo / Ready Player Me bone names (Hips, Spine, LeftArm, ...).
// Set enabled: false to fall back to the code-built figure in character.js.
export const GLB_CONFIG = {
  enabled: false,   // set to true once models/abdullah.glb is your avatar
  url: "models/abdullah.glb",
  animUrl: "models/anims.glb",
  scale: 1,
  clips: { idle: "idle", walk: "walk", jog: "run", nod: "agree" },
  walkSpeed: 1.45,  // metres/second the walk clip covers at timeScale 1
  jogSpeed: 3.9,
};
