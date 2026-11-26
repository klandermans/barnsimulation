/**
 * i18n.js — Tweetalige lokalisatie (Nederlands / Engels)
 * Biedt een centrale vertaaltabel en dynamische vertaalfuncties voor alle UI-elementen.
 */

export const translations = {
    nl: {
        app_title: "🐄 Volledige 3D Koe Simulator — Alle Rundergedragingen & Biomechanica",
        panel_header_title: "🐄 Koe Simulator — Gedrag & Exterieur",
        btn_validation: "🧪 Validatie",
        btn_validation_title: "Start geautomatiseerde biomechanische validatietests",
        panel_toggle_title: "Klap paneel in/uit",
        lang_btn: "🇬🇧 EN",
        lang_title: "Switch to English",

        // Tabs
        tab_fenotype: "🧬 Fenotype",
        tab_productie: "🥛 Productie",
        tab_gedrag: "🏃 Gangwerk",
        tab_welzijn: "❤️ Welzijn & Fysiologie",
        tab_kudde: "🌿 Kudde",

        // Passport
        active_cow_focus: "Actieve Koe Focus:",
        parity: "Pariteit",
        gestation: "Dracht",
        condition: "Conditie",
        breeding_total: "Exterieur",
        horns: "Hoorns",
        horned: "🐂 Gehoornd",
        polled: "✨ Onthoorn / Hoornloos",
        scurs: "🔘 Hoornstompjes",

        // Gaits
        gait_walk: "Lopen (4-takt)",
        gait_walkSlow: "Loom stappen (Traag)",
        gait_trot: "Draven",
        gait_gallopPlay: "Koeiendans / Bokken",
        gait_idle: "Stilstaan",
        gait_idleRest: "Ruststand (3-poten)",
        gait_grazing: "Grazen",
        gait_eatingBunk: "Voerhek vreten",
        gait_eating: "Vreten",
        gait_drinking: "Drinken",
        gait_lieDown: "Gaan liggen",
        gait_standUp: "Opstaan",
        gait_lying: "Borstligging",
        gait_lyingSternal: "Borstligging",
        gait_lyingLateral: "Zijligging (diepe slaap)",
        gait_lyingSleep: "Zijligging (diepe slaap)",
        gait_lyingSleepFlank: "💤 Kop op Flank (REM-slaap)",
        gait_boxHanging: "⚠️ Boxhangen (Wachtstand)",
        gait_backingUp: "Achteruitlopen",
        gait_downerCow: "🚨 Downer Koe (Melkziekte / Borstligging)",

        // UI sections
        sec_crv: "🧬 CRV Lineair Exterieur (Keuring)",
        sec_horns: "🐂 Hoornstatus & Genetische Aanleg",
        sec_coat: "🎨 Ras, Vachtkleur & Huidtekening",
        sec_production: "🥛 Melkproductie, NVI & INET",
        sec_udder_health: "🩺 Uiergezondheid & Robot-geschiktheid",
        sec_locomotion: "🏃 Gangwerk & Locomotiescore (Sprecher 1-5)",
        sec_hoof_scores: "🦶 Sprecher Multilaterale Klauwscores",
        sec_bcs: "⚖️ Lichaamsconditie (BCS 1.0 - 5.0)",
        sec_gestation: "🤰 Dracht & Foetale Buikexpansie",
        sec_rumen: "🌾 Pensvulling (Jan Hulsen Zaagmethode)",
        sec_ethology: "🧠 Ethologie, Welzijn & Pijngezicht",
        sec_excretion: "💩 Uitscheiding & Mestconsistentie",
        sec_herd_inter: "👥 Kudde-Interacties & Choreografie",
        sec_camera: "👁️ Camera & Scène-omgeving",
        sec_telemetry: "📊 Veterinaire Telemetrie & Data",

        // Interactions
        inter_sync_grazing: "🌱 Synchroon Weiden",
        inter_allogrooming: "👅 Social Licking",
        inter_mounting: "🐂 Rijden / Dekken",
        inter_sync_resting: "💤 Kudde Rust",

        // Environment
        env_pasture: "🌿 Weiland (Polder)",
        env_studio: "🏛️ Studio (Klinisch)",

        // Status
        behavior_label: "Gedrag: ",
        score_label: "Score ",
    },
    en: {
        app_title: "🐄 Full 3D Cow Simulator — Cattle Behaviors & Biomechanics",
        panel_header_title: "🐄 Cow Simulator — Behavior & Conformation",
        btn_validation: "🧪 Validation",
        btn_validation_title: "Run automated biomechanical validation tests",
        panel_toggle_title: "Toggle panel open/close",
        lang_btn: "🇳🇱 NL",
        lang_title: "Schakel over naar Nederlands",

        // Tabs
        tab_fenotype: "🧬 Conformation",
        tab_productie: "🥛 Production",
        tab_gedrag: "🏃 Locomotion",
        tab_welzijn: "❤️ Welfare & Physiology",
        tab_kudde: "🌿 Herd",

        // Passport
        active_cow_focus: "Active Cow Focus:",
        parity: "Parity",
        gestation: "Gestation",
        condition: "Condition",
        breeding_total: "Conformation",
        horns: "Horns",
        horned: "🐂 Horned",
        polled: "✨ Dehorned / Polled",
        scurs: "🔘 Scurs",

        // Gaits
        gait_walk: "Walk (4-beat)",
        gait_walkSlow: "Slow Stride",
        gait_trot: "Trot",
        gait_gallopPlay: "Spring Pasture Dance / Bucking",
        gait_idle: "Standing Idle",
        gait_idleRest: "Resting (3-legged)",
        gait_grazing: "Grazing",
        gait_eatingBunk: "Feed Bunk Feeding",
        gait_eating: "Feeding",
        gait_drinking: "Drinking",
        gait_lieDown: "Lying Down",
        gait_standUp: "Standing Up",
        gait_lying: "Sternal Recumbency",
        gait_lyingSternal: "Sternal Recumbency",
        gait_lyingLateral: "Lateral Recumbency (Deep Sleep)",
        gait_lyingSleep: "Lateral Recumbency (Deep Sleep)",
        gait_lyingSleepFlank: "💤 Head on Flank (REM Sleep)",
        gait_boxHanging: "⚠️ Cubicle Perching",
        gait_backingUp: "Backing Up",
        gait_downerCow: "🚨 Downer Cow (Milk Fever / Sternal)",

        // UI sections
        sec_crv: "🧬 Linear Type Traits (Classification)",
        sec_horns: "🐂 Horn Status & Genetics",
        sec_coat: "🎨 Breed, Coat Color & Markings",
        sec_production: "🥛 Milk Production, NVI & INET",
        sec_udder_health: "🩺 Udder Health & Milking Suitability",
        sec_locomotion: "🏃 Locomotion Score (Sprecher 1-5)",
        sec_hoof_scores: "🦶 Sprecher Multilateral Hoof Scores",
        sec_bcs: "⚖️ Body Condition Score (BCS 1.0 - 5.0)",
        sec_gestation: "🤰 Gestation & Fetal Abdominal Sag",
        sec_rumen: "🌾 Rumen Fill (Jan Hulsen Scoring)",
        sec_ethology: "🧠 Ethology, Welfare & Bovine Pain Face",
        sec_excretion: "💩 Excretion & Manure Consistency",
        sec_herd_inter: "👥 Herd Interactions & Social Dynamics",
        sec_camera: "👁️ Camera & Environment",
        sec_telemetry: "📊 Veterinary Biomechanical Telemetry",

        // Interactions
        inter_sync_grazing: "🌱 Synchronized Grazing",
        inter_allogrooming: "👅 Social Allogrooming",
        inter_mounting: "🐂 Mounting / Standing Heat",
        inter_sync_resting: "💤 Herd Resting & Ruminating",

        // Environment
        env_pasture: "🌿 Pasture (Dutch Polder)",
        env_studio: "🏛️ Studio (Clinical)",

        // Status
        behavior_label: "Behavior: ",
        score_label: "Score ",
    }
};

let currentLang = 'nl';

export function getLanguage() {
    return currentLang;
}

export function setLanguage(lang) {
    if (lang !== 'nl' && lang !== 'en') return;
    currentLang = lang;
    document.documentElement.lang = lang;
    localStorage.setItem('cow_sim_lang', lang);
    applyTranslations();
}

export function t(key) {
    const dict = translations[currentLang] || translations.nl;
    return dict[key] || translations.nl[key] || key;
}

export function applyTranslations() {
    const dict = translations[currentLang] || translations.nl;

    // Document title
    if (dict.app_title) document.title = dict.app_title;

    // Elements with data-i18n
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (dict[key]) {
            el.textContent = dict[key];
        }
    });

    // Elements with data-i18n-title
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const key = el.getAttribute('data-i18n-title');
        if (dict[key]) {
            el.setAttribute('title', dict[key]);
        }
    });

    // Language toggle button text
    const langBtn = document.getElementById('lang-toggle-btn');
    if (langBtn) {
        langBtn.textContent = dict.lang_btn;
        langBtn.setAttribute('title', dict.lang_title);
    }

    // Dispatch event for components
    window.dispatchEvent(new CustomEvent('languageChanged', { detail: { lang: currentLang } }));
}
