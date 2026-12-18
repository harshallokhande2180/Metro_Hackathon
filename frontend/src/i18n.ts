export type Lang = 'en' | 'hi' | 'mr';

export const TRANSLATIONS: Record<
  Lang,
  {
    supplierHeader: string;
    liveAlerts: string;
    realtimeSub: string;
    noAlerts: string;
    urgentTag: string;
    fromLabel: string;
    sendOfferBtn: string;
    instantHoldBtn: string;
    privateStockTitle: string;
    privateBadge: string;
    whatsappPrefix: string;
  }
> = {
  en: {
    supplierHeader: 'Supplier / Partner Store View',
    liveAlerts: 'Live Incoming Line-Down SOS Alerts',
    realtimeSub: 'Updates in real time via NestJS Socket.IO',
    noAlerts:
      'No pending SOS alerts right now. Send an SOS from the Factory screen to see it pop up here instantaneously!',
    urgentTag: 'URGENT',
    fromLabel: 'From',
    sendOfferBtn: 'Send Quote Offer',
    instantHoldBtn: 'Instant Hold 2 Hrs',
    privateStockTitle: "Your Node's Stock",
    privateBadge: 'Private to your store (match-only)',
    whatsappPrefix: 'SpareBridge Nagpur Gate-Pass',
  },
  hi: {
    supplierHeader: 'डीलर / पार्टनर स्टोर डेस्क',
    liveAlerts: 'लाइव इमरजेंसी लाइन-डाउन SOS अलर्ट',
    realtimeSub: 'NestJS Socket.IO से तुरंत अपडेट',
    noAlerts:
      'अभी कोई पेंडिंग SOS अलर्ट नहीं है। फैक्ट्री स्क्रीन से SOS भेजते ही यहाँ तुरंत अलर्ट बजेगा!',
    urgentTag: 'अति आवश्यक',
    fromLabel: 'फैक्ट्री',
    sendOfferBtn: 'भाव / ऑफर भेजें',
    instantHoldBtn: 'तुरंत 2 घंटे होल्ड करें',
    privateStockTitle: 'आपके स्टोर का स्टॉक',
    privateBadge: 'पूरी लिस्ट प्राइवेट (सिर्फ मैच दिखेंगे)',
    whatsappPrefix: 'SpareBridge Nagpur गेट-पास',
  },
  mr: {
    supplierHeader: 'डीलर / पार्टनर स्टोअर डेस्क',
    liveAlerts: 'थेट तात्काळ लाईन-डाऊन SOS अलर्ट',
    realtimeSub: 'NestJS Socket.IO द्वारे रिअल-टाइम अपडेट',
    noAlerts:
      'सध्या कोणताही प्रलंबित SOS अलर्ट नाही. फॅक्टरी स्क्रीनवरून SOS पाठवताच येथे लगेच दिसेल!',
    urgentTag: 'तातडीचे',
    fromLabel: 'फॅक्टरी',
    sendOfferBtn: 'दर / ऑफर पाठवा',
    instantHoldBtn: 'लगेच २ तास होल्ड करा',
    privateStockTitle: 'तुमच्या स्टोअरचा साठा',
    privateBadge: 'संपूर्ण यादी खाजगी (फक्त मॅच दिसेल)',
    whatsappPrefix: 'SpareBridge Nagpur गेट-पास',
  },
};
