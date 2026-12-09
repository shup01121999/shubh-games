// Prompts for the games. Written for IELTS-style speaking practice.

export const JAM_TOPICS = [
  "A place you would like to live one day", "The best advice you were ever given", "Why people love street food",
  "A skill everyone should learn before 25", "Life in a big city versus a small town", "Your favourite way to spend a rainy day",
  "Is social media making us lonelier?", "A teacher who changed your life", "The perfect weekend", "Why people keep pets",
  "Something you'd like to invent", "The most useful app on your phone", "Learning a new language as an adult",
  "Should homework be banned?", "A journey you will never forget", "The future of work from home", "A festival you love",
  "Why some people never read books", "The best gift you ever received", "What makes a good friend",
  "Fast fashion and the environment", "Your dream job and why", "A habit you want to break", "Robots in hospitals",
  "Why music matters", "A day without your phone", "Cooking at home versus eating out", "Living abroad",
  "The importance of sleep", "A historical person you'd like to meet", "Public transport in your city",
  "Should university be free?", "Your favourite season", "Online shopping", "The best film you have seen this year",
  "Climate change and everyday choices", "Why people climb mountains", "A building you find beautiful",
  "Being an older or younger sibling", "What you would do with a free year",
];

// Taboo: describe the word without saying it or the four taboo words.
export const TABOO = [
  ["Airport", ["plane", "fly", "flight", "travel"]], ["Umbrella", ["rain", "wet", "open", "weather"]],
  ["Library", ["books", "read", "borrow", "quiet"]], ["Passport", ["travel", "country", "border", "document"]],
  ["Volcano", ["lava", "mountain", "erupt", "hot"]], ["Dentist", ["teeth", "doctor", "mouth", "pain"]],
  ["Chess", ["game", "king", "board", "queen"]], ["Breakfast", ["morning", "eat", "meal", "eggs"]],
  ["Internet", ["online", "web", "computer", "connection"]], ["Wedding", ["marry", "bride", "ring", "ceremony"]],
  ["Desert", ["sand", "hot", "dry", "camel"]], ["Vaccine", ["needle", "disease", "doctor", "injection"]],
  ["Interview", ["job", "questions", "employer", "meeting"]], ["Battery", ["power", "charge", "phone", "energy"]],
  ["Recycling", ["plastic", "waste", "bin", "environment"]], ["Museum", ["art", "history", "exhibition", "visit"]],
  ["Elevator", ["lift", "floor", "building", "up"]], ["Scholarship", ["money", "university", "study", "grant"]],
  ["Traffic", ["cars", "road", "jam", "slow"]], ["Gravity", ["fall", "Newton", "earth", "pull"]],
  ["Salary", ["money", "job", "monthly", "pay"]], ["Rainbow", ["colours", "rain", "sky", "sun"]],
  ["Microscope", ["small", "science", "lens", "cells"]], ["Pilot", ["plane", "fly", "cockpit", "airline"]],
  ["Deadline", ["time", "date", "late", "finish"]], ["Neighbour", ["next", "door", "house", "live"]],
  ["Tourist", ["travel", "visit", "camera", "holiday"]], ["Election", ["vote", "president", "politics", "choose"]],
  ["Glacier", ["ice", "cold", "melt", "mountain"]], ["Podcast", ["listen", "episode", "audio", "show"]],
  ["Budget", ["money", "spend", "plan", "save"]], ["Satellite", ["space", "orbit", "earth", "signal"]],
  ["Lecture", ["university", "professor", "talk", "students"]], ["Robot", ["machine", "artificial", "metal", "programme"]],
  ["Supermarket", ["shop", "food", "buy", "groceries"]], ["Thunder", ["storm", "lightning", "loud", "sky"]],
  ["Password", ["secret", "login", "account", "letters"]], ["Sunscreen", ["sun", "skin", "beach", "burn"]],
  ["Marathon", ["run", "race", "kilometres", "long"]], ["Hospital", ["doctor", "nurse", "sick", "patient"]],
  ["Ambition", ["goal", "dream", "success", "want"]], ["Compass", ["north", "direction", "map", "needle"]],
  ["Homesick", ["home", "miss", "family", "sad"]], ["Procrastinate", ["delay", "later", "lazy", "postpone"]],
  ["Skyscraper", ["tall", "building", "city", "floors"]], ["Translator", ["language", "words", "interpret", "convert"]],
  ["Pollution", ["air", "dirty", "smoke", "environment"]], ["Celebrity", ["famous", "star", "actor", "fans"]],
  ["Subtitles", ["film", "words", "screen", "language"]], ["Jet lag", ["tired", "flight", "time zone", "sleep"]],
];

// Paraphrase relay: say it another way, keeping the meaning.
export const PARAPHRASE = [
  "Most people prefer to live near their workplace.", "The number of cars in cities has increased dramatically.",
  "Children should spend less time looking at screens.", "Learning a foreign language opens many doors.",
  "The government ought to invest more in public transport.", "Many young people find it hard to buy a house.",
  "Exercise improves both physical and mental health.", "Technology has changed the way we communicate.",
  "Tourism can damage the places people come to see.", "It is never too late to learn something new.",
  "Online courses allow people to study at their own pace.", "Fewer people read newspapers than in the past.",
  "Cities are becoming more crowded every year.", "Working from home saves time but can feel lonely.",
  "Healthy food is often more expensive than junk food.", "Many animals are in danger of disappearing forever.",
  "Teachers have a huge influence on their students' futures.", "People today change jobs more often than before.",
  "Advertising encourages us to buy things we do not need.", "Sleep is just as important as diet and exercise.",
  "The price of electricity has risen sharply this year.", "Students learn better when they are interested in the subject.",
  "Robots will probably replace some jobs in the future.", "Travelling abroad helps people understand other cultures.",
  "Plastic waste is a serious problem for the oceans.", "Some people believe that money brings happiness.",
  "A good leader listens before making decisions.", "Smartphones have made cameras almost unnecessary.",
  "Many workers feel stressed because of long hours.", "Public libraries are still valuable in the digital age.",
  "It is difficult to stay motivated when you study alone.", "More women are choosing careers in science.",
  "Fast food restaurants are popular because they are convenient.", "Older people often feel left behind by technology.",
  "Recycling only works if everyone takes part.", "Competition between students can be harmful.",
  "Living in a foreign country can be challenging at first.", "Social media spreads news faster than ever before.",
  "Saving money is easier when you have a clear goal.", "Good communication skills are essential in most jobs.",
];

// Would you rather: choose and give two reasons (like IELTS Part 3).
export const WYR = [
  "live in a big city or in the countryside", "be able to speak every language or play every instrument",
  "travel to the past or to the future", "work from home every day or always in an office", "have more free time or more money",
  "study abroad for a year or work abroad for a year", "read the book or watch the film", "live without music or without films",
  "be famous or be rich", "only eat food from your country or never eat it again", "have a robot cook or a robot cleaner",
  "give up social media or give up sweets for a year", "be the best player in a losing team or the worst in a winning team",
  "live by the sea or in the mountains", "know the answer to every question or be able to ask anyone anything",
  "travel by train or by plane", "have a small house in the centre or a big house far away", "always be early or always be late",
  "learn from a book or from a video", "have a job you love with a low salary or a job you hate with a high salary",
  "spend a holiday alone or with ten friends", "be a teacher or a doctor", "explore space or the deep ocean",
  "never use a phone again or never use a computer again", "write a book or make a film", "live in 1900 or in 2100",
  "have a photographic memory or be able to read very fast", "be good at sport or good at art", "meet your favourite author or your favourite athlete",
  "live without the internet or without air conditioning", "cook every meal or never cook again", "speak perfectly but slowly or quickly with mistakes",
  "have one close friend or many good friends", "take a gap year or start university right away", "visit every country or every planet",
  "always say what you think or never speak again", "have a pet dragon or a pet unicorn", "live in a treehouse or a houseboat",
  "be a beginner at ten things or an expert at one", "have a personal chef or a personal driver",
];

// Story chain: words to build sentences with.
export const STORY_WORDS = (
  "suitcase midnight umbrella secret train letter bridge storm laughter mirror island ticket map dragon " +
  "coffee window stranger festival rocket library mistake promise forest phone garden candle desert key " +
  "camera mountain ocean robot surprise teacher market castle shadow music painting river cloud bicycle " +
  "photograph wallet message balloon ladder engine kitchen moon pyramid volcano lighthouse elevator piano " +
  "passport whisper treasure museum helicopter ghost snow bakery tunnel sandwich diamond carnival invention " +
  "airport compass telescope newspaper raincoat village emperor clock spaceship detective puzzle"
).split(" ");

export const STORY_OPENERS = [
  "It was raining when the phone rang at midnight.", "Nobody in the village had ever seen the old lighthouse lit.",
  "The train stopped suddenly in the middle of the desert.", "On my first day in Zurich, I took the wrong tram.",
  "The letter had no stamp, only a strange drawing.", "Everyone at the party went quiet when she walked in.",
];

export const ALPHABET_TOPICS = [
  "Planning a holiday together", "Cooking dinner for friends", "A day at university", "Moving to a new city",
  "Buying a new phone", "Organising a birthday party", "A job interview", "Getting lost in a foreign city",
  "Training for a marathon", "Choosing a film to watch", "A trip to the zoo", "Starting a small business",
];

// Interview hot seat: IELTS Part 1 questions and Part 2 cards.
export const PART1 = [
  "Do you work or are you a student?", "What do you like most about your hometown?", "Do you prefer mornings or evenings? Why?",
  "How often do you use public transport?", "What kind of music do you like?", "Do you enjoy cooking?", "How do you usually spend your weekends?",
  "Do you like reading? What do you read?", "What was your favourite subject at school?", "Do you prefer texting or calling?",
  "How important is sport in your life?", "Do you like to travel? Where to?", "What do you usually have for breakfast?",
  "Do you prefer shopping online or in shops?", "How do you relax after a busy day?", "Do you like rainy days?",
  "What kind of films do you enjoy?", "Have you ever learned to play an instrument?", "Do you prefer the city or the countryside?",
  "How much time do you spend on your phone each day?", "What is your favourite season?", "Do you like taking photos?",
  "Do you think you are a patient person?", "What do you do to stay healthy?", "Do you enjoy visiting museums?",
  "How do you celebrate your birthday?", "Do you like to wear watches?", "Is it easy to make friends where you live?",
  "Do you prefer to study alone or with others?", "What kind of food is popular in your country?", "Do you like art?",
  "Have you ever been to a wedding?", "Do you like having guests at home?", "How often do you check the news?",
  "Do you like going to the beach?", "What is your favourite room in your home?", "Do you prefer handwriting or typing?",
  "Do you think it is important to plan your day?", "What kind of gifts do you like to receive?", "Do you enjoy being in nature?",
];

export const PART2 = [
  "Describe a person who has inspired you. Say who they are, how you know them, what they did, and explain why they inspired you.",
  "Describe a place you visited that you would like to return to. Say where it is, when you went, what you did, and explain why you want to go back.",
  "Describe a skill you learned that took a long time. Say what it is, how you learned it, what was difficult, and explain how you feel about it now.",
  "Describe a time you helped someone. Say who it was, what the problem was, how you helped, and explain how you felt.",
  "Describe a book or film that made you think. Say what it was, what it was about, when you read or saw it, and explain why it made you think.",
  "Describe an important decision you made. Say what it was, when you made it, what you considered, and explain why it was important.",
  "Describe a celebration you enjoyed. Say what it was, who was there, what happened, and explain why you enjoyed it.",
  "Describe a goal you want to achieve in the next five years. Say what it is, why you chose it, how you plan to do it, and explain how you will feel.",
];

// Synonym tennis: start words.
export const SYNONYM_WORDS = [
  "big", "happy", "fast", "smart", "angry", "important", "difficult", "beautiful", "tired", "rich", "small", "begin",
  "end", "help", "show", "increase", "decrease", "problem", "idea", "strange", "old", "funny", "brave", "quiet", "dirty",
  "cheap", "famous", "careful", "honest", "sad", "afraid", "build", "change", "choose", "improve", "explain", "enough",
  "often", "really", "think", "talk", "walk", "look", "get", "make", "good", "bad", "nice", "interesting", "useful",
];

// ── Harder prompts, used as the pair level rises (level 4+: mixed in; level 7+: mostly these) ──
// Band 7-9 language: abstract Part 3 topics, less common words, longer sentences to paraphrase.

export const JAM_TOPICS_HARD = [
  "Should governments tax unhealthy food?", "Is privacy still possible in the digital age?", "The value of failure",
  "Why some traditions disappear and others survive", "Should art be funded with public money?",
  "Is it ethical to keep animals in zoos?", "How cities could be designed for older people",
  "The influence of advertising on children", "Should voting be compulsory?", "Is space exploration worth the cost?",
  "Why people believe conspiracy theories", "The responsibilities of rich countries towards poorer ones",
  "Will artificial intelligence make education fairer?", "Should museums return objects to their countries of origin?",
  "The role of luck in success", "Is tourism a blessing or a curse for local people?",
  "Why young people are moving away from the countryside", "Should university courses be judged by graduates' salaries?",
  "Can a four-day working week work?", "The pressure to be productive all the time",
];

export const TABOO_HARD = [
  ["Bureaucracy", ["government", "forms", "rules", "office"]], ["Nostalgia", ["past", "memory", "miss", "old"]],
  ["Inflation", ["prices", "money", "rise", "economy"]], ["Sustainability", ["environment", "future", "green", "resources"]],
  ["Hypocrisy", ["say", "do", "pretend", "opposite"]], ["Urbanisation", ["city", "move", "countryside", "population"]],
  ["Biodiversity", ["species", "nature", "animals", "plants"]], ["Censorship", ["ban", "media", "information", "government"]],
  ["Entrepreneur", ["business", "start", "company", "risk"]], ["Globalisation", ["world", "trade", "countries", "international"]],
  ["Empathy", ["feel", "others", "understand", "emotion"]], ["Consensus", ["agree", "group", "everyone", "decision"]],
  ["Renewable", ["energy", "solar", "wind", "again"]], ["Commute", ["travel", "work", "daily", "train"]],
  ["Stereotype", ["idea", "people", "group", "unfair"]], ["Algorithm", ["computer", "steps", "program", "rules"]],
  ["Philanthropy", ["charity", "money", "give", "rich"]], ["Drought", ["water", "rain", "dry", "crops"]],
  ["Curfew", ["night", "home", "time", "rule"]], ["Placebo", ["medicine", "pill", "fake", "effect"]],
];

export const PARAPHRASE_HARD = [
  "Although the policy was well intended, it had a number of unforeseen consequences for small businesses.",
  "The rapid growth of online shopping has forced many traditional retailers to rethink their strategy.",
  "There is little evidence that longer working hours lead to higher productivity.",
  "Unless action is taken soon, several species may become extinct within a generation.",
  "Critics argue that standardised tests measure memory rather than genuine understanding.",
  "The gap between the richest and poorest members of society has widened considerably.",
  "It is often claimed that technology isolates people, yet it also connects communities across the world.",
  "Governments face a difficult choice between economic growth and environmental protection.",
  "A growing number of employees value flexibility more highly than salary.",
  "The decline in reading for pleasure among teenagers has worried educators for some time.",
  "Despite rising awareness, many consumers continue to choose convenience over sustainability.",
  "Access to clean water remains one of the most pressing challenges in developing regions.",
  "Learning from mistakes is arguably more valuable than avoiding them altogether.",
  "The way news is consumed has shifted from print to short videos on social platforms.",
  "Investing in public health is likely to reduce long-term costs for the state.",
  "Few people would dispute that early childhood has a lasting impact on later life.",
];

export const SYNONYM_WORDS_HARD = [
  "significant", "obvious", "complex", "reduce", "essential", "accurate", "efficient", "ambiguous", "crucial",
  "advantage", "consequence", "criticise", "decline", "emphasise", "enormous", "evidence", "frequent", "generous",
  "inevitable", "persuade", "predict", "rare", "reluctant", "sufficient", "temporary", "widespread", "obstacle",
  "maintain", "contemporary", "tremendous",
];
