import { createContext } from "react";

export const LanguageContext = createContext("English");

const translations = {
  Hindi: {
    "YOUR EVERYDAY CITY GUIDE": "आपकी रोज़मर्रा की शहर यात्रा गाइड",
    "Where are you headed today?": "आज कहाँ जाना है?",
    "Start with your bus. The rest of your city is just around the corner.":
      "बस से सफ़र शुरू करें, शहर की बाकी जगहें भी पास हैं।",
    "Data check interval": "डेटा जाँच का अंतराल",
    "Find buses on your route": "अपने रास्ते की बसें खोजें",
    "Choose your stops to see available buses and where each one is.":
      "उपलब्ध बसें और उनकी जगह देखने के लिए अपने स्टॉप चुनें।",
    From: "कहाँ से",
    To: "कहाँ तक",
    At: "यहाँ",
    active: "चालू",
    stops: "स्टॉप",
    "Swap origin and destination": "शुरुआत और मंज़िल बदलें",
    "Search bus routes": "बस का रास्ता खोजें",
    "Search route number or name": "रूट नंबर या नाम खोजें",
    "Find buses": "बसें खोजें",
    "Recent searches": "हाल की खोजें",
    "Saved on this device until you remove them.":
      "हटाने तक ये खोजें इसी डिवाइस पर रहेंगी।",
    "Your searches will appear here.": "आपकी खोजें यहाँ दिखेंगी।",
    Delete: "हटाएँ",
    "Any starting stop": "कोई भी शुरुआती स्टॉप",
    "Any destination": "कोई भी मंज़िल",
    "Active buses right now": "अभी चल रही बसें",
    "Checking active shifts…": "चालू बसों की जानकारी देख रहे हैं…",
    "No active buses running right now. Search stops above to view schedules.":
      "अभी कोई बस नहीं चल रही। समय-सारणी देखने के लिए ऊपर स्टॉप खोजें।",
    "YOUR TRIP": "आपकी यात्रा",
    "Choose a bus": "बस चुनें",
    "Edit stops": "स्टॉप बदलें",
    "Show map": "नक्शा दिखाएँ",
    "Hide map": "नक्शा छिपाएँ",
    "Live bus map": "बसों का लाइव नक्शा",
    "No routes match these stops. Try changing or swapping them.":
      "इन स्टॉप के लिए कोई रूट नहीं मिला। स्टॉप बदलकर फिर देखें।",
    "Route start": "रूट की शुरुआत",
    "Route end": "रूट का अंत",
    "Route start → Route end": "रूट की शुरुआत → रूट का अंत",
    bus: "बस",
    buses: "बसें",
    "View route →": "रूट देखें →",
    "Track →": "ट्रैक करें →",
    "Loading stops…": "स्टॉप की जानकारी लोड हो रही है…",
    "Could not load buses:": "बसों की जानकारी नहीं मिली:",
    "No active buses are available for this trip right now.":
      "इस यात्रा के लिए अभी कोई बस उपलब्ध नहीं है।",
    "← Back to buses": "← बसों पर वापस जाएँ",
    LIVE: "लाइव",
    TELEMETRY: "टेलीमेट्री",
    "LIVE TELEMETRY": "लाइव जानकारी",
    "LIVE NETWORK TELEMETRY": "लाइव नेटवर्क जानकारी",
    "Route:": "रूट:",
    "Route: ": "रूट: ",
    Start: "शुरुआत",
    End: "अंत",
    "Your trip: ": "आपकी यात्रा: ",
    "Route progress": "रूट की प्रगति",
    "Live bus map": "बसों का लाइव नक्शा",
    "Active Vehicle · ": "चालू बस · ",
    "Last known GPS": "आखिरी ज्ञात GPS जगह",
    "Live GPS": "लाइव GPS जगह",
    "Current nearest stop": "सबसे नज़दीकी स्टॉप",
    "LOW": "कम भीड़",
    "MODERATE": "मध्यम भीड़",
    "FULL": "भरा हुआ",
    "OVERLOAD": "बहुत ज़्यादा भीड़",
    "Speed ": "रफ़्तार ",
    Speed: "रफ़्तार",
    "Seats Available": "सीटें उपलब्ध",
    " seats)": " सीटें)",
    " km/h": " किमी/घंटा",
    "Synced ": "अपडेट हुआ ",
    "No active bus dispatched on this route":
      "इस रूट पर अभी कोई बस नहीं भेजी गई है",
    "Route stops and live fares remain available while waiting for an active shift.":
      "बस आने तक रूट के स्टॉप और मौजूदा किराया देख सकते हैं।",
    "All active buses on this route": "इस रूट की सभी चालू बसें",
    "Active bus on this route": "इस रूट की चालू बस",
    "Tap a bus to inspect live telemetry":
      "लाइव जानकारी देखने के लिए बस चुनें",
    Tracking: "ट्रैक हो रही है",
    Inspect: "देखें",
    "STANDARD TRIP FARE": "सामान्य यात्रा किराया",
    "Fare unavailable": "किराये की जानकारी उपलब्ध नहीं है",
    "Choose a starting stop and destination":
      "शुरुआती स्टॉप और मंज़िल चुनें",
    "route discount active": "रूट पर छूट लागू",
    "Trip & fleet overview": "यात्रा और बसों की जानकारी",
    "Select origin & destination for exact fare":
      "सटीक किराये के लिए शुरुआत और मंज़िल चुनें",
    "Live PostGIS fare rule": "लाइव PostGIS किराया नियम",
    "Connected to TRIXUL PostGIS backend":
      "TRIXUL PostGIS सर्वर से जुड़ा है",
    "Arrived at destination": "मंज़िल पर पहुँच गए",
    "Destination passed": "मंज़िल पीछे छूट गई",
    "At your boarding stop": "आपके चढ़ने वाले स्टॉप पर",
    "Awaiting live ETA": "लाइव पहुँचने के समय की प्रतीक्षा है",
    "CROWD DATA UNAVAILABLE": "भीड़ की जानकारी उपलब्ध नहीं",
    "Live map positions are not available for this route yet.":
      "इस रूट की लाइव जगह की जानकारी अभी उपलब्ध नहीं है।",
    "Map tiles are not configured. Set NEXT_PUBLIC_MAP_TILE_URL.":
      "मैप टाइल सेट नहीं हैं। NEXT_PUBLIC_MAP_TILE_URL कॉन्फ़िगर करें।",
    "Map data © OpenStreetMap contributors":
      "मैप डेटा © OpenStreetMap योगदानकर्ता",
    "Map tiles provided by the configured service":
      "मैप टाइल कॉन्फ़िगर की गई सेवा से हैं",
    "Configured map tile provider": "कॉन्फ़िगर की गई मैप सेवा",
    "Map provided by the native map service":
      "मैप आपके डिवाइस की मैप सेवा से है",
    "Configure map tile attribution.": "मैप टाइल का श्रेय कॉन्फ़िगर करें।",
    "Configure NEXT_PUBLIC_MAP_TILE_URL for a consistent tile layer.":
      "एक जैसी मैप टाइल के लिए NEXT_PUBLIC_MAP_TILE_URL कॉन्फ़िगर करें।",
    "More ways we can help": "हम और कैसे मदद कर सकते हैं",
    "Track a route": "रूट ट्रैक करें",
    "Find buses and follow their live stops.":
      "बसें खोजें और उनके लाइव स्टॉप देखें।",
    Feedback: "प्रतिक्रिया",
    "Tell us what could work better.": "बताएँ कि क्या बेहतर हो सकता है।",
    "Help & guide": "मदद और गाइड",
    "See simple steps to plan a trip.":
      "यात्रा की योजना के आसान चरण देखें।",
    "Swaym Yatri · Connected to TRIXUL PostGIS & ETM Telemetry":
      "Swaym Yatri · TRIXUL PostGIS और ETM टेलीमेट्री से जुड़ा है",
    Tracker: "ट्रैकर",
    "Send feedback": "प्रतिक्रिया भेजें",
    Help: "मदद",
    Account: "खाता",
    "Open navigation menu": "नेविगेशन मेनू खोलें",
    "Close navigation menu": "नेविगेशन मेनू बंद करें",
    "Close menu": "मेनू बंद करें",
    "Track route": "रूट ट्रैक करें",
    Theme: "थीम",
    "System default": "सिस्टम के अनुसार",
    Light: "हल्की थीम",
    Dark: "गहरी थीम",
    Language: "भाषा",
    Settings: "सेटिंग",
    "How to use": "ऐप कैसे इस्तेमाल करें",
    "Sign out": "साइन आउट",
    "Sign in": "साइन इन",
    Close: "बंद करें",
    "Close guide": "गाइड बंद करें",
    "Close stop selection": "स्टॉप चयन बंद करें",
    "Choose from stop": "शुरुआती स्टॉप चुनें",
    "Choose to stop": "मंज़िल का स्टॉप चुनें",
    "Select a stop for your journey": "अपनी यात्रा के लिए स्टॉप चुनें",
    "Search stops by name": "नाम से स्टॉप खोजें",
    "Type a stop name": "स्टॉप का नाम लिखें",
    "Any stop": "कोई भी स्टॉप",
    "Stops unavailable · tap to retry":
      "स्टॉप उपलब्ध नहीं हैं · फिर से कोशिश करने के लिए टैप करें",
    "No stops match": "कोई स्टॉप मेल नहीं खाता",
    "No stops match “": "इससे मेल खाने वाला स्टॉप नहीं मिला: “",
    "Estimated stop arrivals": "स्टॉप पर पहुँचने का अनुमानित समय",
    "Tap a stop to board · times are estimates":
      "चढ़ने के लिए स्टॉप चुनें · समय अनुमानित है",
    "Bus here now": "बस अभी यहाँ है",
    Passed: "गुज़र चुका",
    "ETA unavailable": "आने का समय उपलब्ध नहीं",
    "Calculating ETA": "आने का समय निकाला जा रहा है",
    START: "शुरुआत",
    END: "अंत",
    BOARDING: "चढ़ने का स्टॉप",
    " · Bus here": " · बस यहाँ है",
    " km before source": " किमी शुरुआती स्टॉप से पहले",
    " km from source": " किमी शुरुआती स्टॉप से",
    "How to use Swaym Yatri": "Swaym Yatri कैसे इस्तेमाल करें",
    "Choose a theme": "थीम चुनें",
    "Choose a language": "भाषा चुनें",
    "Everyday travel phrases": "रोज़मर्रा की यात्रा के वाक्य",
    "Choose an organization": "संस्था चुनें",
    "Choose System to follow your phone’s display setting.":
      "System चुनें ताकि ऐप आपके फ़ोन की डिस्प्ले सेटिंग अपनाए।",
    "◉  System default": "◉  सिस्टम के अनुसार",
    "☀  Light": "☀  हल्की थीम",
    "☾  Dark": "☾  गहरी थीम",
    Selected: "चुना गया",
    Open: "खोलें",
    "Open ›": "खोलें ›",
    Suggestion: "सुझाव",
    "All organizations (demo)": "सभी संस्थाएँ (डेमो)",
    "Demo Organization A": "डेमो संस्था A",
    "Demo Organization B": "डेमो संस्था B",
    "Demo only. Choosing an organization is saved on this device and does not filter or change data from the server.":
      "सिर्फ डेमो। चुनी गई संस्था इसी डिवाइस पर सेव होगी; इससे सर्वर का डेटा नहीं बदलेगा।",
    Organization: "संस्था",
    "Share app": "ऐप साझा करें",
    "Plan your bus trip with Swaym Yatri.":
      "Swaym Yatri के साथ अपनी बस यात्रा की योजना बनाएँ।",
    "Report an issue": "समस्या की रिपोर्ट करें",
    "report an issue": "समस्या की रिपोर्ट",
    suggestion: "सुझाव",
    "Send a suggestion": "सुझाव भेजें",
    "How to use the app": "ऐप इस्तेमाल करने का तरीका",
    "Choose your stops": "अपने स्टॉप चुनें",
    "Choose your destination": "अपनी मंज़िल चुनें",
    "Find the right bus": "सही बस खोजें",
    "Follow your trip": "अपनी यात्रा देखें",
    "Choose your starting stop. You can also search all routes without selecting stops.":
      "शुरुआत का स्टॉप चुनें या बिना स्टॉप चुने सभी रूट खोजें।",
    "Choose your destination stop, then continue to live bus results.":
      "मंज़िल का स्टॉप चुनें, फिर लाइव बस परिणाम देखें।",
    "Find buses or open an active route to see live stops, locations, arrivals, and fares.":
      "लाइव स्टॉप, स्थान, आगमन समय और किराया देखने के लिए बसें खोजें या चालू रूट खोलें।",
    "Tap Find buses to load matching routes and live bus information.":
      "मिलते-जुलते रूट और लाइव बस की जानकारी पाने के लिए बसें खोजें पर टैप करें।",
    "Pick where you are starting and where you want to go. You can also search by route name or number.":
      "शुरुआत और मंज़िल चुनें। आप रूट के नाम या नंबर से भी खोज सकते हैं।",
    "Compare matching routes, active buses, and the crowd badge before choosing a bus.":
      "बस चुनने से पहले रूट, चालू बसें और भीड़ का संकेत देखें।",
    "Open a bus to see its live position, route stops, arrival estimates, and the standard fare.":
      "बस की लाइव जगह, स्टॉप, पहुँचने का अनुमान और सामान्य किराया देखने के लिए उसे खोलें।",
    "Follow the real route stops here. Select your boarding stop and check arrival estimates.":
      "यहाँ रूट के असली स्टॉप देखें। चढ़ने का स्टॉप चुनें और पहुँचने का अनुमान देखें।",
    "Tap a bus card to open its live route details.":
      "लाइव रूट की जानकारी खोलने के लिए बस कार्ड पर टैप करें।",
    "Review matching routes here. When buses are available, tap a bus card to see its live route.":
      "मिलते-जुलते रूट यहाँ देखें। बस उपलब्ध हो तो उसका लाइव रूट देखने के लिए कार्ड पर टैप करें।",
    "Choose where your trip starts.": "अपनी यात्रा का शुरुआती स्टॉप चुनें।",
    "Choose your destination stop.": "अपनी मंज़िल का स्टॉप चुनें।",
    "Tap an active route to see its stops, bus locations, arrival estimates, and fares.":
      "स्टॉप, बस की जगह, पहुँचने का अनुमान और किराया देखने के लिए चालू रूट पर टैप करें।",
    "Choose both stops and tap Find buses to see matching routes.":
      "मिलते-जुलते रूट देखने के लिए दोनों स्टॉप चुनें और बसें खोजें पर टैप करें।",
    "Choose your start and destination, then tap Find buses to see matching routes.":
      "शुरुआत और मंज़िल चुनें, फिर मिलते-जुलते रूट देखने के लिए बसें खोजें पर टैप करें।",
    "Choose the starting stop.": "शुरुआत का स्टॉप चुनें।",
    "Now choose the destination stop.": "अब मंज़िल का स्टॉप चुनें।",
    "Your stops are ready. Tap Find buses to see matching routes.":
      "आपके स्टॉप तैयार हैं। मिलते-जुलते रूट देखने के लिए बसें खोजें पर टैप करें।",
    "Tap Find buses to see matching routes.":
      "मिलते-जुलते रूट देखने के लिए बसें खोजें पर टैप करें।",
    "Tap a route card to open its live stops, bus location, arrival estimates, and fare.":
      "लाइव स्टॉप, बस की जगह, पहुँचने का अनुमान और किराया देखने के लिए रूट कार्ड पर टैप करें।",
    "Search for buses to view available routes and follow a trip.":
      "उपलब्ध रूट देखने और यात्रा ट्रैक करने के लिए बसें खोजें।",
    "Try the highlighted control, or use Next to continue.":
      "हाइलाइट किए गए विकल्प को आज़माएँ या आगे बढ़ने के लिए आगे दबाएँ।",
    "Locating this feature…": "इस सुविधा को खोजा जा रहा है…",
    "Your stop": "आपका स्टॉप",
    Destination: "मंज़िल",
    "STEP ": "चरण ",
    " OF ": " में से ",
    Back: "वापस",
    Next: "आगे",
    Finish: "समाप्त",
    "Start again": "फिर से शुरू करें",
    "Handy, conversational phrases for everyday bus trips. These are curated phrases, not live machine translations.":
      "बस यात्रा में काम आने वाले रोज़मर्रा के वाक्य। ये चुने हुए वाक्य हैं, मशीन से किए गए अनुवाद नहीं।",
    "Search a phrase or situation": "वाक्य या स्थिति खोजें",
    "No phrases found. Try another word.": "वाक्य नहीं मिला। कोई दूसरा शब्द खोजें।",
    "Ask the driver or conductor before boarding.":
      "चढ़ने से पहले ड्राइवर या कंडक्टर से पूछें।",
    "Useful when you are looking for the right bus stop.":
      "सही बस स्टॉप ढूँढ़ते समय यह वाक्य काम आएगा।",
    "Ask someone nearby to let you know when to get off.":
      "पास बैठे किसी व्यक्ति से अपने स्टॉप पर बताने को कहें।",
    "Ask about the ticket price for your trip.":
      "अपनी यात्रा का टिकट किराया पूछें।",
    "Check whether digital payment is accepted.":
      "पूछें कि डिजिटल भुगतान स्वीकार है या नहीं।",
    "A polite way to check if you can sit here.":
      "यहाँ बैठने की अनुमति पूछने का विनम्र तरीका।",
    "Use when you need help finding your way.":
      "रास्ता ढूँढ़ने में मदद चाहिए तो यह कहें।",
    "Ask for directions to the bus station.":
      "बस अड्डे का रास्ता पूछने के लिए कहें।",
    "Let the driver or another passenger know you are getting off.":
      "ड्राइवर या किसी यात्री को बताएँ कि आपको उतरना है।",
    "Show the stop name on your phone while asking.":
      "पूछते समय फ़ोन पर स्टॉप का नाम दिखाएँ।",
    "Ask whether the bus is delayed.": "पूछें कि बस आने में देर है या नहीं।",
    "A friendly way to thank someone.": "किसी को धन्यवाद देने का दोस्ताना तरीका।",
    "Thanks. Your": "धन्यवाद। आपकी",
    "is saved on this device.": "इसी डिवाइस पर सेव है।",
    "Your message stays on this device.":
      "आपका संदेश इसी डिवाइस पर सेव रहेगा।",
    "Write a message": "अपना संदेश लिखें",
    "Save feedback": "प्रतिक्रिया सेव करें",
    "Close sign in": "साइन इन बंद करें",
    "Sign in with your phone": "फ़ोन नंबर से साइन इन करें",
    "Enter your code": "कोड दर्ज करें",
    "Enter your number in international format, including + and country code.":
      "देश कोड सहित अंतरराष्ट्रीय फ़ॉर्मेट में अपना नंबर लिखें।",
    "Code expires in": "कोड की समय-सीमा",
    "Phone number": "फ़ोन नंबर",
    "Sending code…": "कोड भेजा जा रहा है…",
    "Send one-time code": "एक बार इस्तेमाल होने वाला कोड भेजें",
    "6-digit code": "6 अंकों का कोड",
    "Verifying…": "जाँच हो रही है…",
    "Verify and continue": "जाँचें और आगे बढ़ें",
    "Request another code in": "दूसरा कोड माँगें",
    "Send a new code": "नया कोड भेजें",
    "Change phone number": "फ़ोन नंबर बदलें",
    "Zoom in": "ज़ूम इन करें",
    "Zoom out": "ज़ूम आउट करें",
    "Development sign-in only. No SMS is sent; codes appear in the backend terminal.":
      "यह सिर्फ़ डेवलपमेंट साइन-इन है। SMS नहीं भेजा जाता; कोड बैकएंड टर्मिनल में दिखता है।",
    "Your one-minute code was printed to the backend terminal.":
      "एक मिनट का कोड बैकएंड टर्मिनल में दिखाया गया है।",
  },
  Marathi: {
    "YOUR EVERYDAY CITY GUIDE": "तुमच्या रोजच्या शहर प्रवासासाठी मार्गदर्शक",
    "Where are you headed today?": "आज कुठे जायचे आहे?",
    "Start with your bus. The rest of your city is just around the corner.":
      "बसने प्रवास सुरू करा; शहरातील बाकी ठिकाणेही जवळच आहेत.",
    "Data check interval": "माहिती तपासण्याचे अंतर",
    "Find buses on your route": "तुमच्या मार्गावरील बस शोधा",
    "Choose your stops to see available buses and where each one is.":
      "उपलब्ध बस आणि त्यांची जागा पाहण्यासाठी थांबे निवडा.",
    From: "कुठून",
    To: "कुठपर्यंत",
    At: "येथे",
    active: "सुरू",
    stops: "थांबे",
    "Swap origin and destination": "सुरुवात आणि गंतव्य बदला",
    "Search bus routes": "बस मार्ग शोधा",
    "Search route number or name": "मार्ग क्रमांक किंवा नाव शोधा",
    "Find buses": "बस शोधा",
    "Recent searches": "अलीकडील शोध",
    "Saved on this device until you remove them.":
      "काढून टाकेपर्यंत हे शोध या डिव्हाइसवर जतन राहतील.",
    "Your searches will appear here.": "तुमचे शोध येथे दिसतील.",
    Delete: "काढून टाका",
    "Any starting stop": "कोणताही सुरुवातीचा थांबा",
    "Any destination": "कोणतेही गंतव्य",
    "Active buses right now": "सध्या सुरू असलेल्या बस",
    "Checking active shifts…": "सुरू असलेल्या बस तपासत आहोत…",
    "No active buses running right now. Search stops above to view schedules.":
      "सध्या बस सुरू नाहीत. वेळापत्रक पाहण्यासाठी वर थांबे शोधा.",
    "YOUR TRIP": "तुमचा प्रवास",
    "Choose a bus": "बस निवडा",
    "Edit stops": "थांबे बदला",
    "Show map": "नकाशा दाखवा",
    "Hide map": "नकाशा लपवा",
    "Live bus map": "बसचा थेट नकाशा",
    "No routes match these stops. Try changing or swapping them.":
      "या थांब्यांसाठी मार्ग सापडला नाही. थांबे बदलून पुन्हा पाहा.",
    "Route start": "मार्गाची सुरुवात",
    "Route end": "मार्गाचा शेवट",
    "Route start → Route end": "मार्गाची सुरुवात → मार्गाचा शेवट",
    bus: "बस",
    buses: "बसेस",
    "View route →": "मार्ग पहा →",
    "Track →": "ट्रॅक करा →",
    "Loading stops…": "थांब्यांची माहिती लोड होत आहे…",
    "Could not load buses:": "बसची माहिती मिळाली नाही:",
    "No active buses are available for this trip right now.":
      "या प्रवासासाठी सध्या बस उपलब्ध नाही.",
    "← Back to buses": "← बसच्या यादीकडे परत",
    LIVE: "थेट",
    TELEMETRY: "माहिती",
    "LIVE TELEMETRY": "थेट माहिती",
    "LIVE NETWORK TELEMETRY": "थेट नेटवर्क माहिती",
    "Route:": "मार्ग:",
    "Route: ": "मार्ग: ",
    Start: "सुरुवात",
    End: "शेवट",
    "Your trip: ": "तुमचा प्रवास: ",
    "Route progress": "मार्गाची प्रगती",
    "Active Vehicle · ": "सध्या सुरू असलेली बस · ",
    "Last known GPS": "GPS वरील शेवटची जागा",
    "Live GPS": "थेट GPS",
    "Current nearest stop": "सध्याचा जवळचा थांबा",
    LOW: "कमी गर्दी",
    MODERATE: "मध्यम गर्दी",
    FULL: "भरलेली",
    OVERLOAD: "अतिगर्दी",
    "Speed ": "वेग ",
    Speed: "वेग",
    "Seats Available": "जागा उपलब्ध",
    " seats)": " जागा)",
    " km/h": " किमी/तास",
    "Synced ": "अपडेट ",
    "No active bus dispatched on this route":
      "या मार्गावर सध्या बस सोडलेली नाही",
    "Route stops and live fares remain available while waiting for an active shift.":
      "बस येईपर्यंत मार्गावरील थांबे आणि सध्याचे भाडे पाहू शकता.",
    "All active buses on this route": "या मार्गावरील सर्व सुरू असलेल्या बस",
    "Active bus on this route": "या मार्गावरील सुरू असलेली बस",
    "Tap a bus to inspect live telemetry":
      "थेट माहिती पाहण्यासाठी बस निवडा",
    Tracking: "ट्रॅक करत आहे",
    Inspect: "पहा",
    "STANDARD TRIP FARE": "सामान्य प्रवास भाडे",
    "Fare unavailable": "भाड्याची माहिती उपलब्ध नाही",
    "Choose a starting stop and destination":
      "सुरुवातीचा थांबा आणि गंतव्य निवडा",
    "route discount active": "मार्गावरील सवलत लागू",
    "Trip & fleet overview": "प्रवास आणि बसची माहिती",
    "Select origin & destination for exact fare":
      "अचूक भाड्यासाठी सुरुवात आणि गंतव्य निवडा",
    "Live PostGIS fare rule": "थेट PostGIS भाडे नियम",
    "Connected to TRIXUL PostGIS backend":
      "TRIXUL PostGIS सर्व्हरशी जोडलेले",
    "Arrived at destination": "गंतव्यस्थानी पोहोचले",
    "Destination passed": "गंतव्य मागे पडले",
    "At your boarding stop": "तुमच्या चढण्याच्या थांब्यावर",
    "Awaiting live ETA": "थेट पोहोचण्याच्या वेळेची प्रतीक्षा",
    "CROWD DATA UNAVAILABLE": "गर्दीची माहिती उपलब्ध नाही",
    "Live map positions are not available for this route yet.":
      "या मार्गाचे थेट स्थान सध्या उपलब्ध नाही.",
    "Map tiles are not configured. Set NEXT_PUBLIC_MAP_TILE_URL.":
      "नकाशा टाइल सेट केलेल्या नाहीत. NEXT_PUBLIC_MAP_TILE_URL कॉन्फिगर करा.",
    "Map data © OpenStreetMap contributors":
      "नकाशा डेटा © OpenStreetMap योगदानकर्ते",
    "Map tiles provided by the configured service":
      "नकाशा टाइल कॉन्फिगर केलेल्या सेवेकडून",
    "Configured map tile provider": "कॉन्फिगर केलेली नकाशा सेवा",
    "Map provided by the native map service":
      "नकाशा डिव्हाइसच्या नकाशा सेवेकडून",
    "Configure map tile attribution.": "नकाशा टाइलचे श्रेय कॉन्फिगर करा.",
    "Configure NEXT_PUBLIC_MAP_TILE_URL for a consistent tile layer.":
      "एकसारख्या नकाशा टाइलसाठी NEXT_PUBLIC_MAP_TILE_URL कॉन्फिगर करा.",
    "More ways we can help": "आम्ही आणखी कशी मदत करू शकतो",
    "Track a route": "मार्ग ट्रॅक करा",
    "Find buses and follow their live stops.":
      "बस शोधा आणि त्यांचे थेट थांबे पहा.",
    Feedback: "अभिप्राय",
    "Tell us what could work better.": "काय सुधारता येईल ते सांगा.",
    "Help & guide": "मदत आणि मार्गदर्शक",
    "See simple steps to plan a trip.": "प्रवासाच्या सोप्या पायऱ्या पहा.",
    "Swaym Yatri · Connected to TRIXUL PostGIS & ETM Telemetry":
      "Swaym Yatri · TRIXUL PostGIS आणि ETM टेलीमेट्रीशी जोडलेले",
    Tracker: "ट्रॅकर",
    "Send feedback": "अभिप्राय पाठवा",
    Help: "मदत",
    Account: "खाते",
    "Open navigation menu": "नेव्हिगेशन मेनू उघडा",
    "Close navigation menu": "नेव्हिगेशन मेनू बंद करा",
    "Close menu": "मेनू बंद करा",
    "Track route": "मार्ग ट्रॅक करा",
    Theme: "रूप",
    "System default": "सिस्टमप्रमाणे",
    Light: "हलके रूप",
    Dark: "गडद रूप",
    Language: "भाषा",
    Settings: "सेटिंग्ज",
    "How to use": "अॅप कसे वापरावे",
    "Sign out": "साइन आउट",
    "Sign in": "साइन इन",
    Close: "बंद करा",
    "Close guide": "मार्गदर्शक बंद करा",
    "Close stop selection": "थांब्याची निवड बंद करा",
    "Choose from stop": "सुरुवातीचा थांबा निवडा",
    "Choose to stop": "गंतव्याचा थांबा निवडा",
    "Select a stop for your journey": "प्रवासासाठी थांबा निवडा",
    "Search stops by name": "नावाने थांबा शोधा",
    "Type a stop name": "थांब्याचे नाव लिहा",
    "Any stop": "कोणताही थांबा",
    "Stops unavailable · tap to retry":
      "थांबे उपलब्ध नाहीत · पुन्हा प्रयत्न करण्यासाठी टॅप करा",
    "No stops match": "जुळणारा थांबा नाही",
    "No stops match “": "याच्याशी जुळणारा थांबा नाही: “",
    "Estimated stop arrivals": "थांब्यावर पोहोचण्याची अंदाजे वेळ",
    "Tap a stop to board · times are estimates":
      "बसण्यासाठी थांबा निवडा · वेळ अंदाजे आहे",
    "Bus here now": "बस सध्या येथे आहे",
    Passed: "पुढे निघून गेली",
    "ETA unavailable": "पोहोचण्याची वेळ उपलब्ध नाही",
    "Calculating ETA": "पोहोचण्याची वेळ मोजत आहे",
    START: "सुरुवात",
    END: "शेवट",
    BOARDING: "चढण्याचा थांबा",
    " · Bus here": " · बस येथे आहे",
    " km before source": " किमी सुरुवातीच्या थांब्याआधी",
    " km from source": " किमी सुरुवातीच्या थांब्यापासून",
    "How to use Swaym Yatri": "Swaym Yatri कसे वापरावे",
    "Choose a theme": "रूप निवडा",
    "Choose a language": "भाषा निवडा",
    "Everyday travel phrases": "रोजच्या प्रवासातील वाक्ये",
    "Choose an organization": "संस्था निवडा",
    "Choose System to follow your phone’s display setting.":
      "फोनच्या डिस्प्ले सेटिंगनुसार अॅप ठेवण्यासाठी System निवडा.",
    "◉  System default": "◉  सिस्टमप्रमाणे",
    "☀  Light": "☀  हलके रूप",
    "☾  Dark": "☾  गडद रूप",
    Selected: "निवडले",
    Open: "उघडा",
    "Open ›": "उघडा ›",
    Suggestion: "सूचना",
    "All organizations (demo)": "सर्व संस्था (डेमो)",
    "Demo Organization A": "डेमो संस्था A",
    "Demo Organization B": "डेमो संस्था B",
    "Demo only. Choosing an organization is saved on this device and does not filter or change data from the server.":
      "फक्त डेमोसाठी. निवडलेली संस्था या डिव्हाइसवर जतन होईल; सर्व्हरचा डेटा बदलणार नाही.",
    Organization: "संस्था",
    "Share app": "अॅप शेअर करा",
    "Plan your bus trip with Swaym Yatri.":
      "Swaym Yatri सोबत बस प्रवासाचे नियोजन करा.",
    "Report an issue": "समस्या कळवा",
    "report an issue": "समस्येचा अहवाल",
    suggestion: "सूचना",
    "Send a suggestion": "सूचना पाठवा",
    "How to use the app": "अॅप वापरण्याची पद्धत",
    "Choose your stops": "तुमचे थांबे निवडा",
    "Choose your destination": "तुमचे गंतव्य निवडा",
    "Find the right bus": "योग्य बस शोधा",
    "Follow your trip": "तुमचा प्रवास पाहा",
    "Choose your starting stop. You can also search all routes without selecting stops.":
      "सुरुवातीचा थांबा निवडा किंवा थांबे न निवडता सर्व मार्ग शोधा.",
    "Choose your destination stop, then continue to live bus results.":
      "गंतव्याचा थांबा निवडा आणि थेट बसचे निकाल पहा.",
    "Find buses or open an active route to see live stops, locations, arrivals, and fares.":
      "थेट थांबे, स्थान, आगमन वेळा आणि भाडे पाहण्यासाठी बस शोधा किंवा सुरू असलेला मार्ग उघडा.",
    "Tap Find buses to load matching routes and live bus information.":
      "जुळणारे मार्ग आणि बसची थेट माहिती मिळवण्यासाठी बस शोधा वर टॅप करा.",
    "Pick where you are starting and where you want to go. You can also search by route name or number.":
      "सुरुवात आणि गंतव्य निवडा. मार्गाचे नाव किंवा क्रमांक वापरूनही शोधू शकता.",
    "Compare matching routes, active buses, and the crowd badge before choosing a bus.":
      "बस निवडण्यापूर्वी जुळणारे मार्ग, सुरू असलेल्या बस आणि गर्दीचा संकेत पाहा.",
    "Open a bus to see its live position, route stops, arrival estimates, and the standard fare.":
      "बसचे थेट स्थान, मार्गावरील थांबे, पोहोचण्याचा अंदाज आणि सामान्य भाडे पाहण्यासाठी ती उघडा.",
    "Follow the real route stops here. Select your boarding stop and check arrival estimates.":
      "इथले प्रत्यक्ष मार्ग थांबे पाहा. चढण्याचा थांबा निवडा आणि पोहोचण्याचा अंदाज तपासा.",
    "Tap a bus card to open its live route details.":
      "थेट मार्गाची माहिती पाहण्यासाठी बस कार्डवर टॅप करा.",
    "Review matching routes here. When buses are available, tap a bus card to see its live route.":
      "जुळणारे मार्ग इथे पाहा. बस उपलब्ध असल्यास तिचा थेट मार्ग पाहण्यासाठी बस कार्डवर टॅप करा.",
    "Choose where your trip starts.": "तुमच्या प्रवासाचा सुरुवातीचा थांबा निवडा.",
    "Choose your destination stop.": "तुमच्या गंतव्याचा थांबा निवडा.",
    "Tap an active route to see its stops, bus locations, arrival estimates, and fares.":
      "थांबे, बसचे स्थान, पोहोचण्याचा अंदाज आणि भाडे पाहण्यासाठी सुरू असलेल्या मार्गावर टॅप करा.",
    "Choose both stops and tap Find buses to see matching routes.":
      "जुळणारे मार्ग पाहण्यासाठी दोन्ही थांबे निवडा आणि बस शोधा वर टॅप करा.",
    "Choose your start and destination, then tap Find buses to see matching routes.":
      "सुरुवात आणि गंतव्य निवडा, नंतर जुळणारे मार्ग पाहण्यासाठी बस शोधा वर टॅप करा.",
    "Choose the starting stop.": "सुरुवातीचा थांबा निवडा.",
    "Now choose the destination stop.": "आता गंतव्याचा थांबा निवडा.",
    "Your stops are ready. Tap Find buses to see matching routes.":
      "तुमचे थांबे तयार आहेत. जुळणारे मार्ग पाहण्यासाठी बस शोधा वर टॅप करा.",
    "Tap Find buses to see matching routes.":
      "जुळणारे मार्ग पाहण्यासाठी बस शोधा वर टॅप करा.",
    "Tap a route card to open its live stops, bus location, arrival estimates, and fare.":
      "थेट थांबे, बसचे स्थान, पोहोचण्याचा अंदाज आणि भाडे पाहण्यासाठी मार्ग कार्डवर टॅप करा.",
    "Search for buses to view available routes and follow a trip.":
      "उपलब्ध मार्ग पाहण्यासाठी आणि प्रवास ट्रॅक करण्यासाठी बस शोधा.",
    "Try the highlighted control, or use Next to continue.":
      "हायलाइट केलेले बटण वापरून पाहा किंवा पुढे जाण्यासाठी पुढे दाबा.",
    "Locating this feature…": "हे वैशिष्ट्य शोधत आहे…",
    "Your stop": "तुमचा थांबा",
    Destination: "गंतव्य",
    "STEP ": "टप्पा ",
    " OF ": " पैकी ",
    Back: "मागे",
    Next: "पुढे",
    Finish: "पूर्ण",
    "Start again": "पुन्हा सुरू करा",
    "Handy, conversational phrases for everyday bus trips. These are curated phrases, not live machine translations.":
      "बस प्रवासात उपयोगी पडणारी रोजची बोलण्यातील वाक्ये. ही निवडलेली वाक्ये आहेत, मशीनने केलेले भाषांतर नाही.",
    "Search a phrase or situation": "वाक्य किंवा प्रसंग शोधा",
    "No phrases found. Try another word.": "वाक्य सापडले नाही. दुसरा शब्द शोधा.",
    "Ask the driver or conductor before boarding.":
      "बस मध्ये चढण्यापूर्वी चालक किंवा वाहकाला विचारा.",
    "Useful when you are looking for the right bus stop.":
      "योग्य बस थांबा शोधताना हे वाक्य उपयोगी पडेल.",
    "Ask someone nearby to let you know when to get off.":
      "जवळच्या प्रवाशाला तुमचा थांबा आल्यावर सांगायला सांगा.",
    "Ask about the ticket price for your trip.":
      "तुमच्या प्रवासाचे तिकीट भाडे विचारा.",
    "Check whether digital payment is accepted.":
      "डिजिटल पेमेंट स्वीकारले जाते का ते विचारा.",
    "A polite way to check if you can sit here.":
      "इथे बसता येईल का हे नम्रपणे विचारण्याची पद्धत.",
    "Use when you need help finding your way.":
      "रस्ता शोधण्यासाठी मदत हवी असेल तेव्हा हे वाक्य वापरा.",
    "Ask for directions to the bus station.":
      "बस स्थानकाचा रस्ता विचारण्यासाठी हे वाक्य वापरा.",
    "Let the driver or another passenger know you are getting off.":
      "तुम्हाला उतरायचे आहे हे चालकाला किंवा प्रवाशाला सांगा.",
    "Show the stop name on your phone while asking.":
      "विचारताना फोनवर थांब्याचे नाव दाखवा.",
    "Ask whether the bus is delayed.":
      "बसला उशीर होत आहे का ते विचारा.",
    "A friendly way to thank someone.":
      "एखाद्याचे आभार मानण्याचा आपुलकीचा मार्ग.",
    "Thanks. Your": "धन्यवाद. तुमची",
    "is saved on this device.": "या डिव्हाइसवर जतन आहे.",
    "Your message stays on this device.":
      "तुमचा संदेश या डिव्हाइसवरच राहील.",
    "Write a message": "संदेश लिहा",
    "Save feedback": "अभिप्राय जतन करा",
    "Close sign in": "साइन इन बंद करा",
    "Sign in with your phone": "फोन नंबरने साइन इन करा",
    "Enter your code": "कोड टाका",
    "Enter your number in international format, including + and country code.":
      "देश कोडसह आंतरराष्ट्रीय स्वरूपात तुमचा नंबर लिहा.",
    "Code expires in": "कोडची मुदत",
    "Phone number": "फोन नंबर",
    "Sending code…": "कोड पाठवत आहे…",
    "Send one-time code": "एकदाच वापरायचा कोड पाठवा",
    "6-digit code": "6 अंकी कोड",
    "Verifying…": "तपासत आहे…",
    "Verify and continue": "तपासा आणि पुढे जा",
    "Request another code in": "पुन्हा कोड मागवा",
    "Send a new code": "नवीन कोड पाठवा",
    "Change phone number": "फोन नंबर बदला",
    "Zoom in": "झूम वाढवा",
    "Zoom out": "झूम कमी करा",
    "Development sign-in only. No SMS is sent; codes appear in the backend terminal.":
      "हे फक्त विकासासाठीचे साइन इन आहे. SMS पाठवला जात नाही; कोड बॅकएंड टर्मिनलमध्ये दिसतो.",
    "Your one-minute code was printed to the backend terminal.":
      "एक मिनिटाचा कोड बॅकएंड टर्मिनलमध्ये दाखवला आहे.",
  },
};

function translateDynamic(text, language) {
  let match = text.match(/^Map could not be loaded: (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `नक्शा लोड नहीं हो सका: ${match[1]}`
      : `नकाशा लोड करता आला नाही: ${match[1]}`;
  }
  match = text.match(/^Standard trip fare: ₹(.+)$/);
  if (match) {
    return language === "Hindi"
      ? `सामान्य यात्रा किराया: ₹${match[1]}`
      : `सामान्य प्रवास भाडे: ₹${match[1]}`;
  }
  match = text.match(/^Base fare ₹(.+) \+ ₹(.+)\/km$/);
  if (match) {
    return language === "Hindi"
      ? `आधार किराया ₹${match[1]} + ₹${match[2]}/किमी`
      : `मूळ भाडे ₹${match[1]} + ₹${match[2]}/किमी`;
  }
  match = text.match(/^(From|To): (.+)\. Tap to choose\.$/);
  if (match) {
    const field =
      language === "Hindi"
        ? match[1] === "From"
          ? "कहाँ से"
          : "कहाँ तक"
        : match[1] === "From"
          ? "कुठून"
          : "कुठपर्यंत";
    const stop =
      match[2] === "Any stop"
        ? language === "Hindi"
          ? "कोई भी स्टॉप"
          : "कोणताही थांबा"
        : match[2];
    return language === "Hindi"
      ? `${field}: ${stop}। चुनने के लिए टैप करें।`
      : `${field}: ${stop}. निवडण्यासाठी टॅप करा.`;
  }
  match = text.match(/^View route for bus (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} बस का रूट देखें`
      : `${match[1]} बसचा मार्ग पहा`;
  }
  match = text.match(/^Search again from (.+) to (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} से ${match[2]} तक फिर से खोजें`
      : `${match[1]} ते ${match[2]} पुन्हा शोधा`;
  }
  match = text.match(/^Delete recent search from (.+) to (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} से ${match[2]} की हाल की खोज हटाएँ`
      : `${match[1]} ते ${match[2]}चा अलीकडील शोध काढा`;
  }
  match = text.match(/^STEP (\d+) OF (\d+)$/);
  if (match) {
    return language === "Hindi"
      ? `चरण ${match[1]} में से ${match[2]}`
      : `टप्पा ${match[1]} पैकी ${match[2]}`;
  }
  match = text.match(/^(\d+(?:\.\d+)?) km (before source|from source)$/);
  if (match) {
    if (language === "Hindi") {
      return match[2] === "before source"
        ? `${match[1]} किमी शुरुआती स्टॉप से पहले`
        : `${match[1]} किमी शुरुआती स्टॉप से`;
    }
    return match[2] === "before source"
      ? `${match[1]} किमी सुरुवातीच्या थांब्याआधी`
      : `${match[1]} किमी सुरुवातीच्या थांब्यापासून`;
  }
  match = text.match(/^ETA (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `पहुँचने का अनुमानित समय ${match[1]}`
      : `पोहोचण्याची अंदाजे वेळ ${match[1]}`;
  }
  match = text.match(/^Reached (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} पहुँच गए`
      : `${match[1]} येथे पोहोचली`;
  }
  match = text.match(/^On the way to (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} की ओर जा रही है`
      : `${match[1]} कडे जात आहे`;
  }
  match = text.match(/^Departed (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} से निकल गई`
      : `${match[1]} येथून निघाली`;
  }
  match = text.match(/^About (.+) to (.+)$/);
  if (match) {
    const duration =
      language === "Hindi"
        ? match[1]
            .replace(/(\d+) hrs?/g, "$1 घंटे")
            .replace(/(\d+) min/g, "$1 मिनट")
            .replace("less than 1 min", "1 मिनट से कम")
        : match[1]
            .replace(/(\d+) hrs?/g, "$1 तास")
            .replace(/(\d+) min/g, "$1 मिनिटे")
            .replace("less than 1 min", "1 मिनिटापेक्षा कमी");
    return language === "Hindi"
      ? `${match[2]} तक पहुँचने में लगभग ${duration}`
      : `${match[2]} पर्यंत पोहोचायला अंदाजे ${duration}`;
  }
  match = text.match(/^Code expires in (\d+)s\.$/);
  if (match) {
    return language === "Hindi"
      ? `कोड ${match[1]} सेकंड में समाप्त होगा।`
      : `कोडची मुदत ${match[1]} सेकंदांत संपेल.`;
  }
  match = text.match(/^Request another code in (\d+)s$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} सेकंड में दूसरा कोड माँगें`
      : `${match[1]} सेकंदांनी दुसरा कोड मागवा`;
  }
  match = text.match(/^Last synced (.+) · 10 sec refresh$/);
  if (match) {
    return language === "Hindi"
      ? `आखिरी अपडेट ${match[1]} · हर 10 सेकंड में`
      : `शेवटचे अपडेट ${match[1]} · दर 10 सेकंदांनी`;
  }
  match = text.match(/^Synced (.+)$/);
  if (match) {
    return language === "Hindi"
      ? `अपडेट हुआ ${match[1]}`
      : `अपडेट ${match[1]}`;
  }
  match = text.match(/^(\d+) routes running$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} रूट चल रहे हैं`
      : `${match[1]} मार्ग सुरू आहेत`;
  }
  match = text.match(/^(\d+) active buses across (\d+) routes$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} बसें ${match[2]} रूट पर चल रही हैं`
      : `${match[1]} बस ${match[2]} मार्गांवर सुरू आहेत`;
  }
  match = text.match(/^(\d+) stops · (\d+) active (bus|buses) running$/);
  if (match) {
    if (match[2] === "0") {
      return language === "Hindi"
        ? `${match[1]} स्टॉप · अभी कोई बस नहीं चल रही`
        : `${match[1]} थांबे · सध्या बस सुरू नाही`;
    }
    if (match[2] === "1") {
      return language === "Hindi"
        ? `${match[1]} स्टॉप · 1 बस चल रही है`
        : `${match[1]} थांबे · 1 बस सुरू आहे`;
    }
    return language === "Hindi"
      ? `${match[1]} स्टॉप · ${match[2]} बसें चल रही हैं`
      : `${match[1]} थांबे · ${match[2]} बस सुरू आहेत`;
  }
  match = text.match(/^(\d+) active (bus|buses) · (\d+) stops$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} बसें चालू · ${match[3]} स्टॉप`
      : `${match[1]} बस सुरू · ${match[3]} थांबे`;
  }
  match = text.match(/^(\d+) active buses? running$/);
  if (match) {
    return language === "Hindi"
      ? `${match[1]} बसें चल रही हैं`
      : `${match[1]} बस सुरू आहेत`;
  }
  return null;
}

export function translateText(value, language = "English") {
  if (typeof value !== "string" || language === "English") return value;
  const dictionary = translations[language];
  if (!dictionary) return value;
  const exactValue = dictionary[value];
  if (exactValue) return exactValue;
  const normalized = value.replace(/\s+/g, " ").trim();
  const exact = dictionary[normalized];
  if (exact) {
    const leading = value.match(/^\s*/)?.[0] || "";
    const trailing = value.match(/\s*$/)?.[0] || "";
    return `${leading}${exact}${trailing}`;
  }
  const dynamic = translateDynamic(normalized, language);
  if (dynamic) return dynamic;

  const locationMatch = normalized.match(/^At (.+)$/);
  if (locationMatch) {
    return language === "Hindi"
      ? `यहाँ: ${locationMatch[1]}`
      : `येथे: ${locationMatch[1]}`;
  }
  return value;
}
