// What the demo groups say. Read by scripts/seed-demo.ts.
//
// Three groups of four people, each person speaking one language: 11
// languages between them. Days 1 to 3 become finished shows; day 4 is the
// notes left waiting, which a visitor's own note joins.
//
// Every note was written here by hand, in its own language, with what it
// means in English beside it. Nothing is translated when the script runs,
// so the same text always gives the same audio and a second run is free.
// The wording has not been read by a native speaker of most of these.
import type { Lang } from "@/lib/languages";
import type { GroupType } from "@/lib/pipeline/persona";

export type Day = 1 | 2 | 3 | 4;
export type DemoMember = {
  slug: string;
  name: string;
  lang: Lang;
  /** A Bulbul v4 Flash persona, from the docs' voice catalogue, that is not a host voice. */
  voice: string;
};
export type DemoNote = {
  who: string;
  day: Day;
  text: string;
  /** What it means. For the developer; never spoken. */
  en: string;
  /** A voice reply to that person's note on that day. */
  replyTo?: { who: string; day: Day };
};
export type DemoGroup = {
  kind: GroupType;
  name: string;
  members: DemoMember[];
  /** The question of the day for days 1 to 4. */
  questions: [string, string, string, string];
  /** Listening languages each finished show is made in. */
  languages: Record<1 | 2 | 3, Lang[]>;
  notes: DemoNote[];
};

const ALL: Lang[] = ["en-IN", "hi-IN", "te-IN", "ta-IN", "bn-IN", "mr-IN", "gu-IN", "pa-IN", "kn-IN", "ml-IN", "od-IN"];
const THREE: Lang[] = ["en-IN", "hi-IN", "te-IN"];

export const DEMO_GROUPS: DemoGroup[] = [
  {
    kind: "family",
    name: "The Sharma family",
    members: [
      { slug: "sunita", name: "Sunita", lang: "hi-IN", voice: "shreya_hi_conversational" },
      { slug: "venkat", name: "Venkat", lang: "te-IN", voice: "venkat_te_narration" },
      { slug: "lakshmi", name: "Lakshmi", lang: "ta-IN", voice: "nila_ta_customer" },
      { slug: "arnab", name: "Arnab", lang: "bn-IN", voice: "arnab_bn_conversation" },
    ],
    questions: [
      "What did you eat today that you would recommend?",
      "What made you smile today?",
      "What are you looking forward to this week?",
      "Who helped you today?",
    ],
    // The newest family show is the one in every language.
    languages: { 1: ["en-IN"], 2: ["en-IN"], 3: ALL },
    notes: [
      {
        who: "sunita", day: 1,
        text: "आज मैंने पहली बार अकेले वीडियो कॉल लगाया। पोती ने मुझे अपनी नई साइकिल दिखाई। सच बताऊँ, उससे ज़्यादा खुश तो मैं थी। अब रोज़ कॉल करूँगी।",
        en: "Today I made a video call on my own for the first time. My granddaughter showed me her new cycle. Honestly, I was happier than she was. I will call every day now.",
      },
      {
        who: "venkat", day: 1,
        text: "ఈరోజు ఇంట్లో నేనే బిర్యానీ చేశాను. మొదటిసారి అయినా చాలా బాగా కుదిరింది. పిల్లలు రెండుసార్లు వడ్డించుకున్నారు. అందరికీ తప్పకుండా రెకమెండ్ చేస్తాను.",
        en: "I made biryani at home myself today. It was my first time but it came out really well. The children took second helpings. I recommend it to everyone.",
      },
      {
        who: "lakshmi", day: 1,
        text: "இன்னைக்கு காலையில கோயிலுக்குப் போயிட்டு வந்தேன். வர்ற வழியில நல்ல மல்லிகைப் பூ கிடைச்சது. வீடு முழுக்க வாசனையா இருக்கு. எல்லாரும் நல்லா இருக்கணும்னு வேண்டிக்கிட்டேன்.",
        en: "I went to the temple this morning. On the way back I found lovely jasmine flowers. The whole house smells of them. I prayed that everyone stays well.",
      },
      {
        who: "arnab", day: 2,
        text: "একটা ভালো খবর আছে। আজ আমার প্রমোশনের চিঠি এসেছে। সামনের মাস থেকে আমি টিম লিড। রবিবার সবাইকে মিষ্টি খাওয়াব, কথা দিলাম।",
        en: "I have good news. My promotion letter came today. From next month I am a team lead. Sweets for everyone on Sunday, I promise.",
      },
      {
        who: "sunita", day: 2, replyTo: { who: "venkat", day: 1 },
        text: "वेंकट बेटा, तुम्हारी बिरयानी की बात सुनकर मुँह में पानी आ गया। अगली बार लखनऊ आओ तो मेरे लिए ज़रूर बनाना। रायता मैं बना दूँगी।",
        en: "Venkat, hearing about your biryani made my mouth water. Next time you come to Lucknow, make it for me. I will make the raita.",
      },
      {
        who: "venkat", day: 2,
        text: "ఈరోజు మా పాప స్కూల్ పరుగు పందెంలో రెండో స్థానంలో వచ్చింది. మెడల్ మెడలో వేసుకునే నిద్రపోయింది. అది చూసి నాకు చాలా నవ్వొచ్చింది.",
        en: "Our daughter came second in the school running race today. She fell asleep still wearing the medal. Seeing that made me laugh.",
      },
      {
        who: "lakshmi", day: 3,
        text: "ஒரு நல்ல செய்தி. அடுத்த வாரம் எல்லாரும் சென்னைக்கு வர்றதா முடிவாயிடுச்சு. டிக்கெட் எல்லாம் புக் பண்ணியாச்சு. நான் இப்பவே சமையல் லிஸ்ட் போட ஆரம்பிச்சுட்டேன்.",
        en: "Good news. It is settled that everyone is coming to Chennai next week. All the tickets are booked. I have already started my cooking list.",
      },
      {
        who: "sunita", day: 3,
        text: "आज घुटने का दर्द काफ़ी कम है। डॉक्टर की बताई कसरत रोज़ कर रही हूँ। शाम को पार्क में पूरे दो चक्कर लगाए। इस हफ़्ते सबसे मिलने का इंतज़ार है।",
        en: "My knee hurts much less today. I am doing the doctor's exercises every day. I walked two full rounds of the park this evening. I am looking forward to seeing everyone this week.",
      },
      {
        who: "arnab", day: 3,
        text: "আজ অফিসে সবাই মিলে আমার প্রমোশনের জন্য কেক কাটল। আমি তো লজ্জায় লাল। আর হ্যাঁ, চেন্নাই যাওয়ার জন্য ছুটি পেয়ে গেছি।",
        en: "Everyone at the office cut a cake for my promotion today. I went red with embarrassment. And yes, I have got leave for the Chennai trip.",
      },
      {
        who: "venkat", day: 4,
        text: "ఈరోజు ఆఫీసుకి వెళ్తుంటే బండి పంక్చర్ అయింది. పక్కింటి రమేష్ గారు తన బండి మీద ఆఫీసు దగ్గర దించారు. ఆయన చేసిన సహాయం మర్చిపోలేను.",
        en: "My bike had a puncture on the way to the office today. Our neighbour Ramesh dropped me at the office on his. I will not forget his help.",
      },
      {
        who: "lakshmi", day: 4,
        text: "இன்னைக்கு பக்கத்து வீட்டுப் பொண்ணு போன்ல போட்டோ அனுப்பறது எப்படின்னு சொல்லிக் கொடுத்தா. இனிமே நானே உங்க எல்லாருக்கும் போட்டோ அனுப்புவேன்.",
        en: "The girl next door taught me how to send photos on the phone today. From now on I will send you all photos myself.",
      },
      {
        who: "arnab", day: 4,
        text: "আজ খুব বৃষ্টি হচ্ছিল, আর আমি ছাতা নিতে ভুলে গিয়েছিলাম। অফিসের দারোয়ান দাদা নিজের ছাতাটা আমাকে দিয়ে দিলেন। মানুষটা সত্যিই ভালো।",
        en: "It was raining hard today and I had forgotten my umbrella. The office security guard gave me his own. He really is a good man.",
      },
    ],
  },
  {
    kind: "friends",
    name: "Room 204",
    members: [
      { slug: "nilesh", name: "Nilesh", lang: "mr-IN", voice: "nilesh_mr_conversation" },
      { slug: "bhavik", name: "Bhavik", lang: "gu-IN", voice: "bhavik_gu_conversation" },
      { slug: "harpreet", name: "Harpreet", lang: "pa-IN", voice: "harpreet_pa_narration" },
      { slug: "zara", name: "Zara", lang: "en-IN", voice: "zarina_en_conversation" },
    ],
    questions: [
      "What is the funniest thing that happened to you today?",
      "What did you waste time on today?",
      "What is your plan for the weekend?",
      "What is the best thing you ate this week?",
    ],
    languages: { 1: ["en-IN"], 2: ["en-IN"], 3: THREE },
    notes: [
      {
        who: "nilesh", day: 1,
        text: "आज ऑफिसच्या मीटिंगमध्ये माझा माइक चालूच राहिला. आणि मी आईला फोनवर सांगत होतो की आज रात्री भेंडीची भाजी कर. सगळ्यांनी ऐकलं. आता ऑफिसमध्ये सगळे मला भेंडी म्हणून हाक मारतात.",
        en: "My mic stayed on in the office meeting today. And I was telling my mother on the phone to make okra for dinner tonight. Everyone heard. Now everyone at the office calls me Okra.",
      },
      {
        who: "bhavik", day: 1,
        text: "આજે મેં જિમ જોઈન કર્યું. પહેલા જ દિવસે ટ્રેનરે એટલી કસરત કરાવી કે હવે સીડી પણ ચડાતી નથી. કાલે જઈશ કે નહીં, એ ખબર નથી.",
        en: "I joined a gym today. On the very first day the trainer made me work so hard that I cannot even climb stairs now. I do not know whether I will go tomorrow.",
      },
      {
        who: "harpreet", day: 1,
        text: "ਅੱਜ ਮੈਂ ਨਵੀਂ ਬਾਈਕ ਲੈ ਲਈ। ਰੌਇਲ ਐਨਫੀਲਡ, ਕਾਲੇ ਰੰਗ ਦੀ। ਮੰਮੀ ਨੇ ਪਹਿਲਾਂ ਨਾਰੀਅਲ ਭੰਨਿਆ, ਫਿਰ ਮੈਨੂੰ ਚਾਬੀ ਦਿੱਤੀ। ਅਗਲੀ ਵਾਰ ਮਿਲੇ ਤਾਂ ਸਾਰਿਆਂ ਨੂੰ ਗੇੜਾ ਦਿਆਂਗਾ।",
        en: "I bought a new bike today. A Royal Enfield, in black. Mum broke a coconut first and only then gave me the key. Next time we meet, everyone gets a ride.",
      },
      {
        who: "zara", day: 2,
        text: "Okay, big news. I finally quit my job today. I start at the new company next month, and the pay is much better. The first round is on me when we meet.",
        en: "Okay, big news. I finally quit my job today. I start at the new company next month, and the pay is much better. The first round is on me when we meet.",
      },
      {
        who: "nilesh", day: 2,
        text: "अपडेट देतो. आज बॉसने मला केबिनमध्ये बोलावलं. मला वाटलं, आता गेली नोकरी. पण तो हसला आणि म्हणाला, पुढच्या वेळी माइक बंद कर. वाचलो.",
        en: "An update. The boss called me into his cabin today. I thought, there goes my job. But he laughed and said, next time switch off the mic. I survived.",
      },
      {
        who: "harpreet", day: 2, replyTo: { who: "bhavik", day: 1 },
        text: "ਭਾਵਿਕ, ਜਿਮ ਦਾ ਕੀ ਬਣਿਆ? ਇੱਕ ਦਿਨ ਵਿੱਚ ਹੀ ਹਾਰ ਮੰਨ ਲਈ? ਮੇਰੇ ਨਾਲ ਸ਼ਰਤ ਲਾ ਲੈ, ਤੂੰ ਇੱਕ ਹਫ਼ਤਾ ਵੀ ਨਹੀਂ ਟਿਕਦਾ।",
        en: "Bhavik, what happened to the gym? Given up after one day? Bet with me: you will not last even a week.",
      },
      {
        who: "bhavik", day: 3,
        text: "હરપ્રીત, તારી શરત મંજૂર છે. આજે સતત ત્રીજા દિવસે જિમ ગયો. જે હારે તે બધાને પીઝા ખવડાવશે. તૈયાર રહેજે.",
        en: "Harpreet, I accept your bet. Today I went to the gym for the third day in a row. The loser buys pizza for everyone. Be ready.",
      },
      {
        who: "zara", day: 3,
        text: "Weekend plan. I am booking a villa in Goa for all of us next month. Send me your dates by Sunday, or I am choosing them for you.",
        en: "Weekend plan. I am booking a villa in Goa for all of us next month. Send me your dates by Sunday, or I am choosing them for you.",
      },
      {
        who: "harpreet", day: 3,
        text: "ਗੋਆ ਦਾ ਨਾਂ ਸੁਣ ਕੇ ਹੀ ਮਜ਼ਾ ਆ ਗਿਆ। ਮੈਂ ਤਾਂ ਆਪਣੀ ਨਵੀਂ ਬਾਈਕ ਤੇ ਹੀ ਆਵਾਂਗਾ। ਚੰਡੀਗੜ੍ਹ ਤੋਂ ਗੋਆ, ਪੂਰੇ ਤਿੰਨ ਦਿਨ ਦਾ ਸਫ਼ਰ।",
        en: "Just hearing the word Goa made my day. I am coming on my new bike. Chandigarh to Goa, a full three-day ride.",
      },
      {
        who: "nilesh", day: 4,
        text: "या आठवड्यात आईने पुरणपोळी केली होती. मी एकट्याने पाच खाल्ल्या. आता डाएट पुढच्या महिन्यापासून सुरू करणार.",
        en: "Mum made puran poli this week. I ate five on my own. The diet now starts next month.",
      },
      {
        who: "bhavik", day: 4,
        text: "આજે જિમ પછી સીધો ફાફડા જલેબી ખાવા ગયો. ટ્રેનરને કહેતા નહીં. પણ સાચું કહું, બહુ મજા આવી ગઈ.",
        en: "After the gym today I went straight for fafda and jalebi. Do not tell the trainer. But honestly, it was great.",
      },
      {
        who: "zara", day: 4,
        text: "The best thing I ate this week was a ghee dosa and a filter coffee at six in the morning, after a night out. Nothing beats that.",
        en: "The best thing I ate this week was a ghee dosa and a filter coffee at six in the morning, after a night out. Nothing beats that.",
      },
    ],
  },
  {
    kind: "team",
    name: "Dukaan app team",
    members: [
      { slug: "chetan", name: "Chetan", lang: "kn-IN", voice: "chetan_kn_conversation" },
      { slug: "nimisha", name: "Nimisha", lang: "ml-IN", voice: "nimisha_ml_companion" },
      { slug: "niranjan", name: "Niranjan", lang: "od-IN", voice: "niranjan_or_companion" },
      { slug: "dev", name: "Dev", lang: "en-IN", voice: "dev_en_conversational" },
    ],
    questions: [
      "What are you working on next?",
      "Is anything blocking you?",
      "What are you most looking forward to shipping?",
      "What did you finish today?",
    ],
    languages: { 1: ["en-IN"], 2: ["en-IN"], 3: THREE },
    notes: [
      {
        who: "chetan", day: 1,
        text: "ನಿನ್ನೆ ಪೇಮೆಂಟ್ ಪೇಜ್ ಬಗ್ ಫಿಕ್ಸ್ ಮಾಡಿ ಮುಗಿಸಿದೆ. ಇವತ್ತು ಆರ್ಡರ್ ಹಿಸ್ಟರಿ ಎಪಿಐ ಮೇಲೆ ಕೆಲಸ ಮಾಡ್ತೀನಿ. ಸಂಜೆ ಒಳಗೆ ಟೆಸ್ಟಿಂಗ್‌ಗೆ ಕೊಡ್ತೀನಿ.",
        en: "Yesterday I finished fixing the payment page bug. Today I am working on the order history API. I will hand it over for testing by evening.",
      },
      {
        who: "nimisha", day: 1,
        text: "പുതിയ ഹോം സ്ക്രീനിന്റെ ഡിസൈൻ ഇന്നലെ പൂർത്തിയാക്കി. ഇന്ന് ചെക്കൗട്ട് പേജ് തുടങ്ങും. പക്ഷേ ലോഗോയുടെ ഫൈനൽ ഫയൽ ഇതുവരെ കിട്ടിയിട്ടില്ല. അത് കിട്ടാതെ മുന്നോട്ട് പോകാൻ പറ്റില്ല.",
        en: "I finished the new home screen design yesterday. Today I start the checkout page. But I still have not received the final logo file. I cannot go further without it.",
      },
      {
        who: "niranjan", day: 1,
        text: "କାଲି ମୁଁ ଆଣ୍ଡ୍ରଏଡ୍ ଆପ୍‌ର ଟେଷ୍ଟିଂ ଶେଷ କଲି। ତିନୋଟି ବଗ୍ ମିଳିଲା, ସବୁ ଟିକେଟ୍‌ରେ ଲେଖିଦେଇଛି। ଆଜି ଆଇଫୋନ୍ ଆପ୍ ଟେଷ୍ଟ କରିବି।",
        en: "Yesterday I finished testing the Android app. I found three bugs and wrote them all up as tickets. Today I will test the iPhone app.",
      },
      {
        who: "dev", day: 2,
        text: "Decision needed. The client wants the launch moved up by one week, to the fifteenth. I think we can do it if we drop the wallet feature. Tell me today if you disagree.",
        en: "Decision needed. The client wants the launch moved up by one week, to the fifteenth. I think we can do it if we drop the wallet feature. Tell me today if you disagree.",
      },
      {
        who: "chetan", day: 2,
        text: "ಆರ್ಡರ್ ಹಿಸ್ಟರಿ ಎಪಿಐ ಮುಗಿದಿದೆ. ವಾಲೆಟ್ ಫೀಚರ್ ಬಿಟ್ಟರೆ ಹದಿನೈದಕ್ಕೆ ಲಾಂಚ್ ಮಾಡಬಹುದು. ನನ್ನ ಕಡೆಯಿಂದ ಒಪ್ಪಿಗೆ ಇದೆ.",
        en: "The order history API is done. If we drop the wallet feature we can launch on the fifteenth. I agree from my side.",
      },
      {
        who: "nimisha", day: 2,
        text: "ലോഗോ ഫയൽ കിട്ടി, നന്ദി. ചെക്കൗട്ട് പേജിന്റെ ഡിസൈൻ ഇന്ന് വൈകുന്നേരത്തോടെ തീരും. നാളെ രാവിലെ എല്ലാവർക്കും അയയ്ക്കാം.",
        en: "I got the logo file, thank you. The checkout page design will be finished by this evening. I will send it to everyone tomorrow morning.",
      },
      {
        who: "niranjan", day: 3,
        text: "ଆଇଫୋନ୍ ଆପ୍‌ରେ ଗୋଟିଏ ବଡ଼ ସମସ୍ୟା ଅଛି। ଅର୍ଡର ଦେଲା ପରେ ଆପ୍ ବନ୍ଦ ହୋଇଯାଉଛି। ଏହା ଠିକ୍ ନ ହେଲେ ଲଞ୍ଚ୍ କରିହେବ ନାହିଁ। ଚେତନ, ଦୟାକରି ଆଜି ଦେଖ।",
        en: "There is a big problem in the iPhone app. The app closes after placing an order. We cannot launch unless this is fixed. Chetan, please look at it today.",
      },
      {
        who: "dev", day: 3,
        text: "An update on the launch. The client has agreed to drop the wallet, so the fifteenth is confirmed. Thank you all for moving fast. I am writing the release notes today.",
        en: "An update on the launch. The client has agreed to drop the wallet, so the fifteenth is confirmed. Thank you all for moving fast. I am writing the release notes today.",
      },
      {
        who: "nimisha", day: 3,
        text: "ചെക്കൗട്ട് ഡിസൈൻ എല്ലാവർക്കും അയച്ചിട്ടുണ്ട്. ഇന്ന് ആപ്പ് സ്റ്റോറിലേക്കുള്ള സ്ക്രീൻഷോട്ടുകൾ തയ്യാറാക്കും. നാളെ ഉച്ചയ്ക്ക് മുമ്പ് തീർക്കാം.",
        en: "I have sent the checkout design to everyone. Today I will prepare the screenshots for the app store. I will finish before noon tomorrow.",
      },
      {
        who: "chetan", day: 4,
        text: "ಐಫೋನ್ ಕ್ರ್ಯಾಶ್ ಬಗ್ ಫಿಕ್ಸ್ ಆಗಿದೆ. ಪೇಮೆಂಟ್ ಆದಮೇಲೆ ಒಂದು ತಪ್ಪು ಸ್ಕ್ರೀನ್ ತೆರೆಯುತ್ತಿತ್ತು. ನಿರಂಜನ್, ಈಗ ಮತ್ತೊಮ್ಮೆ ಟೆಸ್ಟ್ ಮಾಡಿ.",
        en: "The iPhone crash bug is fixed. A wrong screen was opening after payment. Niranjan, please test it once more now.",
      },
      {
        who: "niranjan", day: 4,
        text: "ଚେତନଙ୍କ ଫିକ୍ସ୍ ମୁଁ ଟେଷ୍ଟ କରିଛି, ଏବେ ପେମେଣ୍ଟ ଠିକ୍ ଚାଲୁଛି। ଆଜି ପୂରା ଆପ୍ ଆଉଥରେ ଟେଷ୍ଟ କରିବି।",
        en: "I have tested Chetan's fix and payment works properly now. Today I will test the whole app once more.",
      },
      {
        who: "dev", day: 4,
        text: "The release notes are done and shared. Today I am on a call with the client at four to walk them through the build. Nothing is blocking me.",
        en: "The release notes are done and shared. Today I am on a call with the client at four to walk them through the build. Nothing is blocking me.",
      },
    ],
  },
];
