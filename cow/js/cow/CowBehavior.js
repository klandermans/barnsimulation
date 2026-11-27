/**
 * CowBehavior.js — Complete Ethologische & Biomechanische Gedragsengine voor Rundvee
 *
 * Bevat de volledige wetenschappelijke taxonomie van rundveegedragingen:
 * 1. Locomotie & Spel (Stap, Draf, Koeiendans/Bokken, Grazen, Voerhek, Drinken, 3-potenstand, Achteruit)
 * 2. Kreupelheidsschaal (Sprecher 1-5, LV/RV/LA/RA, kopknik, abductie, duty cycle)
 * 3. Lighoudingen & Transities (Opstaan: achterhand eerst, Neerliggen, Borstligging, Zijligging, Hondenzit)
 * 4. Sociaal & Reproductief (Tochtigheid, Flehmen lipkrul, Loeien, Dreighouding, Bespringen)
 * 5. Comfort & Verzorging (Flanklikken, Kopschudden, Pootstampen, Oorflikkeren, Staartzwiepen)
 * 6. Stress & Gezondheid (Hittestress Panting 0-4, Tong uitsteken, Buikpijn/Zaagbokshouding, Pijngezicht, Lethargisch)
 * 7. Eliminatie (Mesten, Plassen)
 * 8. Vertering (Herkauwen 55-70 bpm met slokdarmslikgolf)
 * 9. Anatomische Kinetica (Vrije scapula, Reciproque apparaat, Kootgewricht doorvering, Oogknipperen)
 */

import * as THREE from 'three';
import { PhysicsSpring } from '../utils/PhysicsSpring.js';

const _tempEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _tempQuat  = new THREE.Quaternion();
const _tempVecGuard   = new THREE.Vector3();
const _tempMatGuard   = new THREE.Matrix4();
const _tempDeltaGuard = new THREE.Vector3();

// Werkelijke klauwzool-offsets (in lokale Rig*LegAnkle coördinaten, 1 unit = 1 cm)
// Gemeten op de GLB-hoofmesh (zool, teen en hiel voor beide klauwen) zodat ook bij afwikkelen geen punt onder Y=0 zakt
const HOOF_SOLE_OFFSETS = {
    hoofFL: [
        new THREE.Vector3(16.2, -1.7, -5.4),
        new THREE.Vector3(16.2, -1.7,  5.4),
        new THREE.Vector3(10.1, -7.7, -3.1),
        new THREE.Vector3(10.1, -7.7,  3.1),
        new THREE.Vector3( 2.0, -8.2, -2.5),
        new THREE.Vector3( 2.0, -8.2,  2.5),
        new THREE.Vector3(18.3,  1.5, -3.0),
        new THREE.Vector3(18.3,  1.5,  3.0),
    ],
    hoofFR: [
        new THREE.Vector3(16.2, -1.7,  5.4),
        new THREE.Vector3(16.2, -1.7, -5.4),
        new THREE.Vector3(10.1, -7.7,  3.1),
        new THREE.Vector3(10.1, -7.7, -3.1),
        new THREE.Vector3( 2.0, -8.2,  2.5),
        new THREE.Vector3( 2.0, -8.2, -2.5),
        new THREE.Vector3(18.3,  1.5,  3.0),
        new THREE.Vector3(18.3,  1.5, -3.0),
    ],
    hoofHL: [
        new THREE.Vector3(15.0, -3.9,  3.6),
        new THREE.Vector3(15.0, -3.9, -3.6),
        new THREE.Vector3(11.5, -7.4,  2.5),
        new THREE.Vector3(11.5, -7.4, -2.5),
        new THREE.Vector3( 0.0, -6.0,  2.5),
        new THREE.Vector3( 0.0, -6.0, -2.5),
        new THREE.Vector3(19.6,  0.7,  2.3),
        new THREE.Vector3(19.6,  0.7, -2.3),
    ],
    hoofHR: [
        new THREE.Vector3(15.0, -3.9, -3.6),
        new THREE.Vector3(15.0, -3.9,  3.6),
        new THREE.Vector3(11.5, -7.4, -2.5),
        new THREE.Vector3(11.5, -7.4,  2.5),
        new THREE.Vector3( 0.0, -6.0, -2.5),
        new THREE.Vector3( 0.0, -6.0,  2.5),
        new THREE.Vector3(19.6,  0.7, -2.3),
        new THREE.Vector3(19.6,  0.7,  2.3),
    ],
};
const _MUZZLE_TIP_OFFSET = new THREE.Vector3(36.1, 1.9, 0.0);
const _TONGUE_TIP_OFFSET = new THREE.Vector3(6.0, 0.8, 0.0);

// 4-takt hoefimpact fasen in loopcyclus (FL -> HR -> FR -> HL)
const GAIT_STRIKE_PHASES = {
    FL: 0.08, // Linksvoor (LV)
    HR: 0.33, // Rechtsachter (RA)
    FR: 0.58, // Rechtsvoor (RV)
    HL: 0.83, // Linksachter (LA)
};

export class CowBehavior {
    constructor(mixer, animClips, model, cowIndex = 0, poseOptions = {}) {
        this.cowIndex = cowIndex;
        this.isSelected = (cowIndex === 0);
        this.mixer = mixer;
        this.clips = animClips;
        this.model = model;
        this.poseOptions = poseOptions;
        this.lyingModel = poseOptions.lyingModel || null;
        this.eatingModel = poseOptions.eatingModel || null;
        this.cowGroup = poseOptions.group || null;
        this.transitionTimer = 0;
        this.time  = cowIndex * 1.73; // Offset zodat koeien niet identiek synchroon ademen

        // ── Volledige State Machine van Alle Rundergedragingen ─────────────────
        this.state = {
            // Locomotie & Gangwerk
            gait:               'walk',      // 'walk'|'trot'|'gallopPlay'|'idle'|'idleRest'|'grazing'|'eatingBunk'|'drinking'|'lieDown'|'standUp'|'lyingSternal'|'lyingLateral'|'backingUp'
            walkSpeed:          1.0,         // 0.3 - 2.0 m/s

            // Kreupelheid per hoef (Sprecher 1-5 multilateraal)
            hoofScores:         { FL: 1.0, FR: 1.0, HL: 1.0, HR: 1.0 },
            locomotionScore:    1.0,         // 1.0 t/m 5.0 (max van alle hoeven)
            lameLeg:            'FL',        // 'FL' (LV), 'FR' (RV), 'HL' (LA), 'HR' (RA)

            // Lichaamsconditie & Fysiologie
            rumenFill:          0.65,        // 0=ingevallen, 1=volle pens links
            rumenScore:         3.0,         // Jan Hulsen Zaagmethode: 1.0 (diep hol) t/m 5.0 (bol)
            dungScore:          3.0,         // Mestconsistentie: 1 (waterdun) t/m 5 (paardenvijgen)
            hockScore:          1.0,         // Hak- en kniebeschadiging: 1 (gaaf) t/m 4 (bursitis)
            teatScore:          1.0,         // Speenconditiescore: 1 (glad) t/m 4 (bloemkool/eeltkraag)
            udderFill:          0.50,        // 0=leeg, 1=vol
            breathingRate:      26,          // 15 - 100+ bpm

            // Zoötechniek & Lichaamsconditie (Ferguson et al. 1994 / Edmonson et al. 1989)
            parity:             2,           // 0=vaars, 1=eersterangs, 2-3=volwassen, 4-5=oudere meerkalfs
            gestationDays:      0,           // 0 - 282 dagen (rund ~280d)
            bcs:                3.0,         // Body Condition Score: 1.0 - 5.0 (stappen 0.25)
            hasHorns:           true,        // false = Onthoorn / Hoornloos (polled), true = Gehoornd
            hornScale:          1.0,         // 0.0 = Glad onthoorn, 0.35 = Scurs / Stompen, 1.0 = Gehoornd, 1.3 = Lang

            // Micro-gedragingen: Vertering & Voeding
            ruminating:         false,       // Herkauwen
            ruminateRate:       60,          // 50-70 kauwslagen/min

            // Micro-gedragingen: Sociaal & Reproductie
            estrus:             false,       // Tochtigheid (sta-tocht)
            flehmen:            false,       // Flehmen respons (lipkrul)
            bellowing:          false,       // Loeien
            headButtThreat:     false,       // Dreighouding (kop laag, hoorns voorwaarts)
            mounting:           false,       // Bespringen / rijden

            // Sociale & Kudde-Interacties (Onderzoek Broom & Fraser 2015 / Bouissou 2001)
            allogroomingActive:   false,     // Likken van partner (hals/schoft, Laister 2011)
            allogroomingReceiver: false,     // Ontvanger van allogrooming (hartslagverlaging)
            headAversion:         false,     // Onderdanig afwenden van de kop
            socialSniffing:       false,     // Neus-aan-neus snuffelen / begroeting

            // Micro-gedragingen: Zelfverzorging & Comfort
            flankLicking:       false,       // Zelf likken op flank
            headShake:          false,       // Vliegenschudden
            footStamping:       false,       // Pootstampen tegen vliegen
            earFlickL:          false,       // Oorlinks richten
            earFlickR:          false,       // Oorrechts richten
            tailSwish:          0.25,        // Staartzwaai-intensiteit
            tailSwishIntensity: 0.25,

            // Micro-gedragingen: Pathologie, Gezondheid & Stress
            heatStress:         false,       // Hittestress (hijgen)
            pantingScore:       0,           // 0-4 schaal
            bovinePainFace:     false,       // Gleerup et al. 2015
            sawhorseStance:     false,       // Buikpijn zaagbokshouding
            lethargic:          false,       // Ziek/lusteloos
            dogSitting:         false,       // Paralyse nervus obturatorius

            // Micro-gedragingen: Uitscheiding
            defecation:         false,       // Mesten
            urination:          false,       // Plassen

            // Biomechanische Kinetica Toggles (Onderzoeks-validatie)
            enableSynsarcosis:  true,        // Dorsale scapula translatie
            enableReciprocal:   true,        // Reciproque apparaat achterhand
            enableFetlockSpring:true,        // Kogelgewricht doorvering
            enableEyelidBlink:  true,        // Knipperen
        };

        // ── Live Telemetrie ───────────────────────────────────────────────────
        this.telemetry = {
            cyclePhase: 0,
            dutyCycles: { FL: 0.62, FR: 0.62, HL: 0.62, HR: 0.62 },
            grfRelief: { FL: 100, FR: 100, HL: 100, HR: 100 },
            headNodDeg: 0,
            spineArchDeg: 0,
            abductionDeg: 0,
            pelvicTiltDeg: 0,
            currentPantingScore: 0,
            chewingRateBpm: 0,
            bolusChews: 0,
        };

        // ── Actions & Clips ───────────────────────────────────────────────────
        this.actions       = {};
        this.currentAction = null;
        this._buildActions();

        // ── Timing & Sub-state Trackers ───────────────────────────────────────
        this.walkCyclePhase = 0;
        this.ruminateCycle      = 0;
        this.ruminatePaused     = false;
        this.ruminatePauseTimer = 0;
        this.bolusChewTime      = 0;
        this.blinkTimer         = 3.2;
        this.isBlinking         = false;
        this._blinkDurationTimer = 0;
        this._turnReturnTimer    = 0;
        this._turnReturnGait     = null;
        this._autoEarLFlickTimer = 0;
        this._autoEarRFlickTimer = 0;
        this._autoStampTimer     = 0;
        this.lyingFactor        = 0;
        this.lateralLyingFactor = 0;
        this.transitionDone     = false;
        this._dirtyBones        = [];

        // ── Veer-fysica ───────────────────────────────────────────────────────
        this.springs = {
            udderX: new PhysicsSpring(0, 1.2, 110, 12),
            udderZ: new PhysicsSpring(0, 1.2, 110, 12),
            tailX:  new PhysicsSpring(0, 0.8,  65,  6),
            tailZ:  new PhysicsSpring(0, 0.8,  65,  6),
            earL:   new PhysicsSpring(0, 0.3, 220, 16),
            earR:   new PhysicsSpring(0, 0.3, 220, 16),
            fetlockFL: new PhysicsSpring(0, 1.0, 180, 18),
            fetlockFR: new PhysicsSpring(0, 1.0, 180, 18),
            fetlockHL: new PhysicsSpring(0, 1.0, 180, 18),
            fetlockHR: new PhysicsSpring(0, 1.0, 180, 18),
        };

        // ── Auto-ethologische timers ──────────────────────────────────────────
        this._auto = { earL: 4.2, earR: 5.8, tail: 6.5, stamp: 12.0, blink: 3.5 };

        // ── Botten cachen ─────────────────────────────────────────────────────
        this.bones = {};
        this._cacheBones();

        // ── Skinned Meshes voor anatomische BCS- & Dracht-sculptuur ───────────
        this.sculptMeshes = [];
        this._initSculptMeshes();
        this._lastConformationKey = null;

        // ── IK Targets ────────────────────────────────────────────────────────
        this.ikTargets = {
            FL: new THREE.Vector3( 0.30, 0,  0.85),
            FR: new THREE.Vector3(-0.30, 0,  0.85),
            HL: new THREE.Vector3( 0.25, 0, -0.75),
            HR: new THREE.Vector3(-0.25, 0, -0.75),
        };

        this.setGait('walk');
    }

    _cacheBones() {
        const nameMap = {
            root:          ['RigRoot', 'RootNode'],
            pelvis:        ['RigPelvis'],
            spine1:        ['RigSpine1'],
            spine2:        ['RigSpine2'],
            spine3:        ['RigSpine3'],
            chest:         ['RigChest'],
            neck1:         ['RigNeck1'],
            neck2:         ['RigNeck2'],
            neck3:         ['RigNeck3'],
            neck4:         ['RigNeck4'],
            head:          ['RigHead'],
            jaw:           ['RigJaw'],
            tongue1:       ['RigTongue1'],
            tongue2:       ['RigTongue2'],
            tongue3:       ['RigTongue3'],
            eyelidL:       ['RigLEyelid'],
            eyelidR:       ['RigREyelid'],
            eyeL:          ['RigLEye'],
            eyeR:          ['RigREye'],
            earL:          ['RigLEar'],
            earR:          ['RigREar'],
            shoulderFL:    ['RigLShoulderBlade'],
            collarFL:      ['RigLFLegCollarbone'],
            upperLegFL:    ['RigLFLeg1'],
            lowerLegFL:    ['RigLFLeg2'],
            pasternFL:     ['RigLFLeg3'],
            hoofFL:        ['RigLFLegAnkle'],
            shoulderFR:    ['RigRShoulderBlade'],
            collarFR:      ['RigRFLegCollarbone'],
            upperLegFR:    ['RigRFLeg1'],
            lowerLegFR:    ['RigRFLeg2'],
            pasternFR:     ['RigRFLeg3'],
            hoofFR:        ['RigRFLegAnkle'],
            upperLegHL:    ['RigLBLeg1'],
            lowerLegHL:    ['RigLBLeg2'],
            pasternHL:     ['RigLBLeg3'],
            hoofHL:        ['RigLBLegAnkle'],
            upperLegHR:    ['RigRBLeg1'],
            lowerLegHR:    ['RigRBLeg2'],
            pasternHR:     ['RigRBLeg3'],
            hoofHR:        ['RigRBLegAnkle'],
            tail0:         ['RigTail1'],
            tail1:         ['RigTail2'],
            tail2:         ['RigTail3'],
            tail3:         ['RigTail4'],
            tail4:         ['RigTail5'],
            tail5:         ['RigTail6'],
            udder1:        ['RigUdder1'],
            udder2:        ['RigUdder2'],
        };

        const byName = {};
        this.model.traverse(o => { if (o.name) byName[o.name] = o; });

        for (const [key, candidates] of Object.entries(nameMap)) {
            this.bones[key] = null;
            for (const n of candidates) {
                if (byName[n]) {
                    const b = byName[n];
                    b._baseQuat = b.quaternion.clone();
                    b._basePos  = b.position.clone();
                    b._baseScale= b.scale.clone();
                    this.bones[key] = b;
                    break;
                }
            }
        }
    }

    _initSculptMeshes() {
        this.sculptMeshes = [];
        const models = [this.model, this.lyingModel, this.eatingModel].filter(Boolean);
        models.forEach(mod => {
            mod.traverse(obj => {
                if (obj.isMesh && obj.geometry) {
                    if (!obj.geometry.userData.basePositions && obj.geometry.attributes.position) {
                        obj.geometry.userData.basePositions = new Float32Array(obj.geometry.attributes.position.array);
                    }
                    if (obj.geometry.userData.basePositions) {
                        // Pre-bereken exact hoorn-masker (479 vertices).
                        // Onderscheidt de hoorns 100% scherp van de hersenpan/schedel en van de oren!
                        if (!obj.geometry.userData.hornMask) {
                            const count = obj.geometry.attributes.position.count;
                            const uv = obj.geometry.attributes.uv;
                            const b = obj.geometry.userData.basePositions;
                            const mask = new Uint8Array(count);
                            if (uv) {
                                for (let i = 0; i < count; i++) {
                                    const u = uv.getX(i), v = uv.getY(i);
                                    const idx = i * 3;
                                    const x = b[idx], y = b[idx + 1];
                                    if (u <= 0.105 && v <= 0.195 && y > 1.40 && Math.abs(x) > 0.06) {
                                        mask[i] = 1;
                                    }
                                }
                            }
                            obj.geometry.userData.hornMask = mask;
                        }
                        this.sculptMeshes.push(obj);
                    }
                }
            });
        });
    }

    /**
     * Authentieke Veterinaire Conformatie-Sculptuur (Ferguson et al. 1994 / Edmonson et al. 1989 / Penn State)
     * Vormt rechtstreeks de diagnostische anatomische herkenningspunten op de vertexgeometrie:
     * 1. Zichtbare ribben (Costae)
     * 2. Ingevallen hongergroeve vs bolle vulling (Fossa paralumbalis)
     * 3. Scherpe lendenrichel (Processus transversi / Loin shelf)
     * 4. Heupknobbels (Tuber coxae / Hooks): scherpe hoeken vs rond vetkussen
     * 5. Zitbeenknobbels (Tuber ischiadica / Pins): scherpe pinnen vs ingebed
     * 6. De "V" vs "U" diagnostische lijn tussen hook en pin
     * 7. Staartinplant & sacrale holte (Cavitas sacralis): diep hol vs vetbulten (fat patches)
     * 8. Rugkam (Processus spinosi): dakvormige zaagrug vs vlakke rug met vetkammen
     * 9. Boeg / Borstkwab (Brisket): vetkwab bij overconditie
     * 10. Dracht: Ventrale buikdoorhang (Ventral Sag) van 45-65kg zware uterus
     * 11. Dracht: Rechterflank asymmetrie (kalf rechtsonder in de buikholte)
     * 12. Pensvulling: Linkerflank (reticulorumen vult linker fossa paralumbalis)
     * 13. Pariteit: Volwassen frame-ontwikkeling
     * 
     * VOORDEEL: Doordat alle vormveranderingen direct op de hoekpunten plaatsvinden,
     * is er NUL sprake van bot-schaalvermenigvuldiging (compounding in Spine1->2->3->Chest).
     * De koe kan NOOIT grotesk breed of hoog worden wanneer alle sliders op maximum staan!
     */
    _applyAnatomicalConformation(bcs, gestDays, parity, rumenFill) {
        const hornScale = (this.state && this.state.hornScale !== undefined) ? this.state.hornScale : (this.state && this.state.hasHorns ? 1.0 : 0.0);
        const bt = (this.breedingManager) ? this.breedingManager.getTraits() : {};
        const key = `${bcs.toFixed(2)}_${gestDays}_${parity}_${rumenFill.toFixed(2)}_${hornScale.toFixed(2)}_${bt.stature||100}_${bt.chestWidth||100}_${bt.bodyDepth||100}_${bt.angularity||100}_${bt.rumpAngle||100}_${bt.rumpWidth||100}_${bt.foreUdder||100}_${bt.rearUdderHeight||100}_${bt.suspensoryLigament||100}`;
        if (this._lastConformationKey === key) return;
        if (!this.sculptMeshes || this.sculptMeshes.length === 0) {
            this._initSculptMeshes();
        }
        if (this.sculptMeshes.length === 0) return;

        this._lastConformationKey = key;

        // Smoothstep helper voor vloeiende anatomische overgangen
        const smoothstep = (min, max, val) => {
            const x = Math.max(0, Math.min(1, (val - min) / (max - min)));
            return x * x * (3 - 2 * x);
        };

        const dBCS = (bcs - 3.0) / 2.0; // -1.0 (BCS 1.0 uitgemergeld) tot +1.0 (BCS 5.0 vet)
        const thin = Math.max(0, -dBCS); // 0..1 (mate van magerheid)
        const fat  = Math.max(0, dBCS);  // 0..1 (mate van vetzucht)

        const gestProg = Math.max(0, Math.min(1.0, gestDays / 280.0));
        const fetalVolume = Math.pow(gestProg, 2.8); // Exponentiële foetale groei in trimester 3

        const parityDelta = (parity === 0 ? -0.018 : (parity >= 4 ? 0.024 : 0.0));

        // CRV lineaire modifiers (-1.0 .. +1.0)
        const modAngularity = ((bt.angularity || 100) - 100) / 12.0;
        const modBodyDepth  = ((bt.bodyDepth || 100) - 100) / 12.0;
        const modChestWidth = ((bt.chestWidth || 100) - 100) / 12.0;
        const modRumpWidth  = ((bt.rumpWidth || 100) - 100) / 12.0;
        const modForeUdder  = ((bt.foreUdder || 100) - 100) / 12.0;
        const modRearUdderH = ((bt.rearUdderHeight || 100) - 100) / 12.0;
        const modCleft      = ((bt.suspensoryLigament || 100) - 100) / 12.0;

        this.sculptMeshes.forEach(mesh => {
            const geom = mesh.geometry;
            const posAttr = geom.attributes.position;
            if (!posAttr) return;
            const p = posAttr.array;
            const b = geom.userData.basePositions;
            if (!b) return;
            const hornMask = geom.userData.hornMask;

            for (let i = 0; i < posAttr.count; i++) {
                const idx = i * 3;
                let x = b[idx];
                let y = b[idx + 1];
                let z = b[idx + 2];
                const absX = Math.abs(x);
                const signX = Math.sign(x) || 1;

                // 1. RIBBEN (Costae): Z = -0.65 tot -0.05, Y = 0.70 tot 1.30, absX > 0.15
                // Zichtbaarheid van ribben bij schrale koeien (BCS <= 2.5) en open ribwelving (CRV Ribvorm)
                if (z > -0.65 && z < -0.05 && y > 0.70 && y < 1.30 && absX > 0.15) {
                    const ribFreq = 38.0;
                    const ribWave = Math.sin((z - -0.65) * ribFreq);
                    const ribWeight = Math.sin(((z - -0.65) / 0.60) * Math.PI) * Math.sin(((y - 0.70) / 0.60) * Math.PI);
                    const ribTotalAmp = thin * 0.035 + Math.max(0, modAngularity) * 0.024;
                    if (ribTotalAmp > 0) {
                        // Ribtoppen blijven op het skeletvlak (max +0.008m), intercostale ruimtes vallen diep in (-X)
                        const ribProfile = Math.min(0.20, ribWave);
                        x += signX * ribProfile * ribTotalAmp * ribWeight;
                    }
                    if (fat > 0) {
                        // Vette koe: gladstrijkend vetdek over ribben
                        x += signX * fat * 0.035 * ribWeight;
                    }
                }

                // 1b. ALGEMENE ROMPVERSMALLING EN OPGETROKKEN BUIK BIJ MAGERTE (Subcutaan vetverlies):
                if (thin > 0) {
                    // Flank- en ribkastexpandering neemt af (slanke torso)
                    if (z > -0.80 && z < 0.18 && y > 0.55 && y < 1.22 && absX > 0.12) {
                        const barrelWeight = Math.sin(((z - -0.80) / 0.98) * Math.PI) * Math.sin(((y - 0.55) / 0.67) * Math.PI);
                        x -= signX * thin * 0.038 * barrelWeight;
                    }
                    // Opgetrokken buiklijn (ventrale uitholling bij afwezigheid van buikvet)
                    if (z > -0.70 && z < 0.05 && y > 0.45 && y < 0.82) {
                        const tuckWeight = Math.sin(((z - -0.70) / 0.75) * Math.PI) * Math.sin(((y - 0.45) / 0.37) * Math.PI);
                        y += thin * 0.028 * tuckWeight;
                    }
                }

                // 2. HONGERGROEVE & KORTE RIBBEN (Fossa paralumbalis & Processus transversi):
                // Z = -0.85 tot -0.55, Y = 0.90 tot 1.32, absX > 0.12
                if (z > -0.85 && z < -0.55 && y > 0.90 && y < 1.32 && absX > 0.12) {
                    const fossaWeight = Math.sin(((z - -0.85) / 0.30) * Math.PI) * Math.sin(((y - 0.90) / 0.42) * Math.PI);
                    if (thin > 0) {
                        if (y < 1.22) {
                            // Diep ingevallen driehoekige hongergroeve
                            x -= signX * thin * 0.085 * fossaWeight;
                        } else {
                            // Korte ribben (lumbar shelf) vormen een scherpe richel boven de holte
                            x += signX * thin * 0.015 * fossaWeight;
                        }
                    } else if (fat > 0) {
                        // Vette koe: hongergroeve is strak/bol gevuld met vetweefsel
                        x += signX * fat * 0.065 * fossaWeight;
                    }
                }

                // 3. HEUPKNOBBELS (Tuber coxae / Hook bones):
                // Z rond -0.84, Y rond 1.28
                if (z > -0.92 && z < -0.76 && y > 1.18 && y < 1.36 && absX > 0.16) {
                    const distHook = Math.hypot((z - -0.84) * 2.5, (y - 1.28) * 2.0);
                    if (distHook < 0.22) {
                        const hookWeight = Math.cos(distHook * Math.PI / 0.22 * 0.5);
                        if (thin > 0) {
                            // Botknobbel tekent scherp af tegen ingevallen omliggend weefsel
                            x += signX * thin * 0.018 * hookWeight;
                        } else if (fat > 0) {
                            // Zacht afgerond en ingebed in vetkussen
                            x += signX * fat * 0.025 * hookWeight;
                            y += fat * 0.015 * hookWeight;
                        }
                    }
                }

                // 4. ZITBEENKNOBBELS (Tuber ischiadica / Pin bones):
                // Z rond -1.12, Y rond 1.22
                if (z > -1.22 && z < -1.00 && y > 1.12 && y < 1.34 && absX > 0.08) {
                    const distPin = Math.hypot((z - -1.12) * 2.0, (y - 1.22) * 2.0);
                    if (distPin < 0.22) {
                        const pinWeight = Math.cos(distPin * Math.PI / 0.22 * 0.5);
                        if (thin > 0) {
                            // Scherpe hoekige botpinnen zonder extra hoogte-expansie
                            z -= thin * 0.020 * pinWeight;
                            x += signX * thin * 0.015 * pinWeight;
                        } else if (fat > 0) {
                            // Begraven onder vetkussens
                            z += fat * 0.035 * pinWeight;
                            x += signX * fat * 0.040 * pinWeight;
                        }
                        // Pariteit: bredere bekkenpinnen bij meerkalfskoeien vs vaarzen
                        x += signX * (parity === 0 ? -0.025 : (parity >= 4 ? 0.035 : 0.0)) * pinWeight;
                    }
                }

                // 5. DE "V" VS "U" LIJN TUSSEN HOOK EN PIN:
                // Z tussen -1.08 en -0.85, Y = 1.10 tot 1.32, absX > 0.14
                if (z > -1.08 && z < -0.85 && y > 1.10 && y < 1.32 && absX > 0.14) {
                    const vWeight = Math.sin(((z - -1.08) / 0.23) * Math.PI);
                    if (thin > 0) {
                        // Diepe V-vormige kuil tussen heup- en zitbeen
                        x -= signX * thin * 0.075 * vWeight;
                        y -= thin * 0.030 * vWeight;
                    } else if (fat > 0) {
                        // U-vorm / komvormig gevuld met vet
                        x += signX * fat * 0.060 * vWeight;
                        y += fat * 0.020 * vWeight;
                    }
                }

                // 6. STAARTINPLANT & THURL (Cavitas sacralis / Holte naast staartbasis):
                // Z = -1.28 tot -1.05, Y = 1.25 tot 1.45, absX > 0.02 && absX < 0.15
                if (z > -1.28 && z < -1.05 && y > 1.25 && y < 1.45 && absX > 0.02 && absX < 0.15) {
                    const tailCavWeight = Math.sin(((z - -1.28) / 0.23) * Math.PI) * Math.sin(((y - 1.25) / 0.20) * Math.PI);
                    if (thin > 0) {
                        // Diepe holtes naast de staartwortel (sunken tailhead cavity)
                        x -= signX * thin * 0.090 * tailCavWeight;
                        y -= thin * 0.060 * tailCavWeight;
                    } else if (fat > 0) {
                        // Vetkussens (fat patches / vetbulten) naast de staartbasis
                        x += signX * fat * 0.095 * tailCavWeight;
                        y += fat * 0.070 * tailCavWeight;
                    }
                }

                // 7. RUGKAM & ZAAGRUG (Processus spinosi):
                // Z = -0.95 tot 0.15, Y = 1.15 tot 1.45, absX < 0.14
                if (z > -0.95 && z < 0.15 && y > 1.15 && absX < 0.14) {
                    const spineDist = absX / 0.14;
                    if (thin > 0) {
                        // Zaagrug anatomie (Ferguson 1994):
                        // De botkam groeit nooit omhoog (geen hoogte-toename van het skelet).
                        // Het scherpe dakeffect ontstaat doordat de parasagittale rugspieren (m. longissimus dorsi)
                        // ter weerszijden van de kam invallen (-Y en -X).
                        if (absX >= 0.02) {
                            const paraWeight = Math.sin(((absX - 0.02) / 0.12) * Math.PI);
                            y -= thin * 0.035 * paraWeight;
                            x -= signX * thin * 0.015 * paraWeight;
                        }
                    } else if (fat > 0) {
                        // Vlakke rug met vetkammen / ruggeul (vetkussens ter weerszijden)
                        if (absX >= 0.02) {
                            const paraWeight = Math.sin(((absX - 0.02) / 0.12) * Math.PI);
                            y += fat * 0.020 * paraWeight;
                            x += signX * fat * 0.025 * paraWeight;
                        }
                    }
                }

                // 8. BORSTKWAB / DEWLAP (Brisket):
                // Z = 0.0 tot 0.35, Y = 0.55 tot 0.90, absX < 0.18
                if (z > 0.0 && z < 0.35 && y > 0.55 && y < 0.90 && absX < 0.18) {
                    if (fat > 0) {
                        const dewlapWeight = Math.sin(((z - 0.0) / 0.35) * Math.PI) * Math.sin(((y - 0.55) / 0.35) * Math.PI);
                        y -= fat * 0.055 * dewlapWeight;
                        x += signX * fat * 0.040 * dewlapWeight;
                    }
                }

                // 9. DRACHT: VENTRALE BUIKDOORHANG (Ventral Sag van zwaar kalf 45-65kg):
                // Z = -0.75 tot 0.05, Y = 0.45 tot 0.85
                if (z > -0.75 && z < 0.05 && y > 0.45 && y < 0.85) {
                    const sagWeight = Math.sin(((z - -0.75) / 0.80) * Math.PI) * Math.sin(((y - 0.45) / 0.40) * Math.PI);
                    y -= fetalVolume * 0.110 * sagWeight;
                    x += signX * fetalVolume * 0.045 * sagWeight;
                }

                // 10. DRACHT: RECHTERFLANK ASYMMETRIE (Kalf bevindt zich rechts / -X):
                // Alleen rechterflank (x < -0.08), Z = -0.70 tot -0.15, Y = 0.50 tot 0.90
                if (x < -0.08 && z > -0.70 && z < -0.15 && y > 0.50 && y < 0.90) {
                    const rWeight = Math.sin(((z - -0.70) / 0.55) * Math.PI) * Math.sin(((y - 0.50) / 0.40) * Math.PI);
                    x -= fetalVolume * 0.095 * rWeight; // naar rechts (-X) uitzetten
                }

                // 11. PENSVULLING: LINKERFLANK (Reticulorumen links / +X - Jan Hulsen Zaagmethode):
                // Alleen linkerflank (x > 0.08), Z = -0.85 tot -0.45, Y = 0.75 tot 1.25
                if (x > 0.08 && z > -0.85 && z < -0.45 && y > 0.75 && y < 1.25) {
                    const rumenWeight = Math.sin(((z - -0.85) / 0.40) * Math.PI) * Math.sin(((y - 0.75) / 0.50) * Math.PI);
                    const rumenDelta = (rumenFill - 0.5) * 0.125 * rumenWeight;
                    x += rumenDelta; // naar links (+X) bij volle pens, naar binnen (-X) bij lege pens / diepe hongergroeve
                }

                // 12. CRV LINEAIRE KENMERKEN SCULPTING (Voorhand, Inhoud, Kruisbreedte, Uier)
                // A. Voorhand / Chest Width: Z = -0.15 tot 0.30, Y = 0.60 tot 1.30, absX > 0.10
                if (z > -0.15 && z < 0.30 && y > 0.60 && y < 1.30 && absX > 0.10) {
                    const axillaDamp = (z > 0.05 && z < 0.28 && y < 0.95 && absX > 0.14) ? 0.30 : 1.0;
                    x += signX * modChestWidth * 0.045 * axillaDamp;
                }
                // B. Inhoud / Rompdiepte: Z = -0.65 tot 0.15, Y = 0.50 tot 1.05
                if (z > -0.65 && z < 0.15 && y > 0.50 && y < 1.05) {
                    const axillaDamp = (z > 0.02 && z < 0.15 && y < 0.95 && absX > 0.14) ? 0.30 : 1.0;
                    y -= modBodyDepth * 0.055;
                    x += signX * modBodyDepth * 0.035 * axillaDamp;
                }
                // C. Kruisbreedte: Z = -1.25 tot -0.75, Y = 1.05 tot 1.38, absX > 0.10
                if (z > -1.25 && z < -0.75 && y > 1.05 && y < 1.38 && absX > 0.10) {
                    x += signX * modRumpWidth * 0.050;
                }
                // D. Uierconformatie (Vooruier, Achteruierhoogte, Ophangband): Z = -1.05 tot -0.70, Y = 0.45 tot 0.85
                if (z > -1.05 && z < -0.70 && y > 0.45 && y < 0.85) {
                    // Ophangband (centrale groeve bij x rond 0)
                    if (absX < 0.05) {
                        y += modCleft * 0.035 * (1.0 - absX / 0.05);
                    }
                    // Vooruieraanhechting (z > -0.80)
                    if (z > -0.80) {
                        z += modForeUdder * 0.040;
                    }
                    // Achteruierhoogte (z < -0.92)
                    if (z < -0.92) {
                        y += modRearUdderH * 0.045;
                    }
                }

                // 13. PARITEITSKADER (Rompbreedte vaars vs meerkalfs)
                if (z > -0.85 && z < 0.20 && y > 0.50 && y < 1.25 && absX > 0.10) {
                    x += signX * parityDelta;
                }

                // 14. HOORNS (Gehoornd vs Onthoorn / Genetisch Hoornloos / Scurs)
                // Maakt uitsluitend gebruik van het specifieke hoornmasker (479 vertices).
                // Hierdoor blijven de schedelkruin/hersenpan en de oren 100% onaangeroerd!
                const isHorn = hornMask ? hornMask[i] : (geom.attributes.uv && geom.attributes.uv.getX(i) <= 0.105 && geom.attributes.uv.getY(i) <= 0.195 && b[idx + 1] > 1.40 && absX > 0.06);
                if (isHorn) {
                    if (hornScale !== 1.0) {
                        const baseX = signX * 0.118;
                        const baseY = 1.432;
                        const baseZ = 0.972;
                        const retract = 1.0 - Math.max(0.0, Math.min(1.4, hornScale));
                        x = x + (baseX - x) * retract;
                        y = y + (baseY - y) * retract;
                        z = z + (baseZ - z) * retract;
                    }
                }

                p[idx]     = x;
                p[idx + 1] = y;
                p[idx + 2] = z;
            }

            posAttr.needsUpdate = true;
            geom.computeVertexNormals();
            geom.normalsNeedUpdate = true;
        });
    }

    /**
     * Schakelt tussen Gehoornd, Onthoorn (Polled) en Hoornstompjes (Scurs)
     * @param {boolean|number} enabledOrScale - true/false of schaal 0.0 .. 1.4
     */
    setHorns(enabledOrScale) {
        if (typeof enabledOrScale === 'boolean') {
            this.state.hasHorns = enabledOrScale;
            this.state.hornScale = enabledOrScale ? 1.0 : 0.0;
        } else {
            const s = Math.max(0.0, Math.min(1.4, parseFloat(enabledOrScale)));
            this.state.hornScale = s;
            this.state.hasHorns = s > 0.05;
        }
        this._lastConformationKey = null;
        this._applyAnatomicalConformation(this.state.bcs, this.state.gestationDays, this.state.parity, this.state.rumenFill);
    }

    _resetProceduralBones() {
        // Wortelpositie altijd resetten naar (0, 0, 0) om per-frame accumulatie te voorkomen
        if (this.bones.root) {
            this.bones.root.position.set(0, 0, 0);
        }
        // Herstel botten die door eerdere procedurele rotaties waren aangepast als de AnimationMixer
        // ze dit frame niet heeft overschreven (bijv. constante 2-keyframe tracks zoals jaw/tongue
        // in idle/walk, ontbrekende tracks in lyingSternal-subclip, of herhaalde update()-calls).
        if (this._dirtyBones && this._dirtyBones.length > 0) {
            const eps = 1e-5;
            for (let i = 0; i < this._dirtyBones.length; i++) {
                const b = this._dirtyBones[i];
                if (b && b._preProcQuat && b._postProcQuat) {
                    const q = b.quaternion;
                    const p = b._postProcQuat;
                    if (Math.abs(q.x - p.x) < eps && Math.abs(q.y - p.y) < eps &&
                        Math.abs(q.z - p.z) < eps && Math.abs(q.w - p.w) < eps) {
                        q.copy(b._preProcQuat);
                    }
                }
                if (b) b._procDirty = false;
            }
            this._dirtyBones.length = 0;
        }
    }

    _markBoneProcedural(b) {
        if (!b || b._procDirty) return;
        if (!b._preProcQuat) {
            b._preProcQuat = new THREE.Quaternion();
            b._postProcQuat = new THREE.Quaternion();
        }
        b._preProcQuat.copy(b.quaternion);
        b._procDirty = true;
        this._dirtyBones.push(b);
    }

    _commitProceduralBones() {
        if (!this._dirtyBones) return;
        for (let i = 0; i < this._dirtyBones.length; i++) {
            const b = this._dirtyBones[i];
            if (b && b._postProcQuat) {
                b._postProcQuat.copy(b.quaternion);
            }
        }
    }

    _createReversedClip(clip, newName) {
        const dur = clip.duration;
        const reversedTracks = [];
        for (const track of clip.tracks) {
            const times = track.times;
            const values = track.values;
            const n = times.length;
            const itemSize = values.length / n;

            const newTimes = new Float32Array(n);
            const newValues = new Float32Array(values.length);

            for (let i = 0; i < n; i++) {
                const srcIdx = n - 1 - i;
                newTimes[i] = Math.max(0, dur - times[srcIdx]);
                for (let k = 0; k < itemSize; k++) {
                    newValues[i * itemSize + k] = values[srcIdx * itemSize + k];
                }
            }
            reversedTracks.push(new track.constructor(track.name, newTimes, newValues));
        }
        return new THREE.AnimationClip(newName, dur, reversedTracks);
    }

    _buildActions() {
        // 1. Zorg voor een perfecte, stabiele stationaire borstligging clip (subclip van lieDown t=4.75s)
        if (this.clips['lieDown'] && !this.clips['lyingSternal']) {
            this.clips['lyingSternal'] = THREE.AnimationUtils.subclip(
                this.clips['lieDown'],
                'lyingSternal',
                280,
                286,
                60
            );
        }

        // 2. Zorg dat standUp een zuiver omgekeerde lieDown cyclus volgt:
        // Runder-biomechanica: achterhand eerst hoog omhoog, voorhand volgt!
        if (this.clips['lieDown'] && !this.clips['standUpBio']) {
            this.clips['standUpBio'] = this._createReversedClip(this.clips['lieDown'], 'standUpBio');
        }

        const map = {
            walk:        ['walk', 'Loco_Walk', 'Armature.001|Loco_Walk|BaseLayer'],
            walkSlow:    ['walk', 'Loco_Walk'],
            trot:        ['trot', 'Loco_Trot-IP'],
            backingUp:   ['backingUp', 'Loco_WalkBack-IP'],
            gallopPlay:  ['gallopPlay', 'Loco_Sprint-IP'],
            idle:        ['idle', 'stand0', 'stand1', 'Stand_00-IP', 'Stand_01-IP'],
            idleRest:    ['idleRest', 'Stand_01-IP', 'Stand_02-IP'],
            grazing:     ['grazing', 'eating0', 'eating1', 'Eating_01-IP'],
            eating:      ['eating', 'Eating_02-IP'],
            drinking:    ['drinking', 'Drinking_01-IP'],
            lying:       ['lyingSternal', 'lying', 'sitting0', 'Sitting_00-IP'],
            lyingSternal:['lyingSternal', 'lying', 'Sitting_00-IP'],
            sittingLook: ['sittingLook', 'Sitting_01-IP'],
            lyingSleep:  ['lyingSternal', 'lyingSleep', 'Sitting_02-IP'],
            lieDown:     ['lieDown', 'lyingDown', 'Trans_Stand_To_Sitting-IP'],
            standUp:     ['standUpBio', 'standUp', 'standingUp', 'Trans_Sitting_To_Stand-IP'],
            downerCow:   ['lyingSternal', 'lying', 'Sitting_00-IP'],
        };

        for (const [key, candidates] of Object.entries(map)) {
            for (const ck of candidates) {
                if (this.clips[ck]) {
                    const action = this.mixer.clipAction(this.clips[ck]);
                    this.actions[key] = action;
                    break;
                }
            }
        }

        // Mixer finished listener voor overgang na voltooien van opstaan of transities
        this.mixer.addEventListener('finished', (e) => {
            if (this.actions['standUp'] && e.action === this.actions['standUp']) {
                this.setGait('idle');
            } else if (this.actions['lieDown'] && e.action === this.actions['lieDown']) {
                this.setGait(this.state.gait === 'downerCow' ? 'downerCow' : 'lyingSternal');
            }
        });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // PUBLIEKE API & CONTROLLER KOPPELING
    // ═══════════════════════════════════════════════════════════════════════════

    setGait(gait) {
        if (gait === 'turnLeft90') {
            this.turn90('left');
            return;
        }
        if (gait === 'turnRight90') {
            this.turn90('right');
            return;
        }

        if (gait !== 'walk') {
            this._turnReturnTimer = 0;
            this._turnReturnGait = null;
        }

        this.state.gait = gait;
        const prevAction = this.currentAction;

        let targetKey = 'idle';
        if (gait === 'walk') targetKey = 'walk';
        else if (gait === 'walkSlow') targetKey = 'walkSlow';
        else if (gait === 'trot') targetKey = 'trot';
        else if (gait === 'gallopPlay') targetKey = 'gallopPlay';
        else if (gait === 'backingUp') targetKey = 'backingUp';
        else if (gait === 'idle') targetKey = 'idle';
        else if (gait === 'idleRest') targetKey = 'idleRest';
        else if (gait === 'grazing') targetKey = 'grazing';
        else if (gait === 'eatingBunk' || gait === 'eating') targetKey = 'eating';
        else if (gait === 'drinking') targetKey = 'drinking';
        else if (gait === 'lyingSternal' || gait === 'lying') targetKey = 'lyingSternal';
        else if (gait === 'lyingSleepFlank') targetKey = 'lyingSternal';
        else if (gait === 'boxHanging') targetKey = 'idle';
        else if (gait === 'lyingLateral' || gait === 'lyingSleep') targetKey = 'lyingSternal';
        else if (gait === 'lieDown') targetKey = 'lieDown';
        else if (gait === 'standUp') targetKey = 'standUp';
        else if (gait === 'downerCow' || gait === 'downer' || gait === 'fallen') targetKey = 'downerCow';

        if (gait === 'boxHanging') {
            const idleAction = this.actions['idle'];
            if (idleAction) {
                if (prevAction && prevAction !== idleAction) prevAction.fadeOut(0.35);
                idleAction.reset();
                idleAction.setLoop(THREE.LoopRepeat, Infinity);
                idleAction.paused = false;
                idleAction.setEffectiveWeight(1.0);
                idleAction.fadeIn(0.35);
                idleAction.play();
                this.currentAction = idleAction;
                this._updateStatusUI();
                return;
            }
        }

        if (gait === 'lieDown') {
            const lieAction = this.actions['lieDown'];
            if (lieAction) {
                if (prevAction && prevAction !== lieAction) prevAction.fadeOut(0.25);
                lieAction.reset();
                lieAction.setLoop(THREE.LoopOnce, 1);
                lieAction.clampWhenFinished = true;
                lieAction.paused = false;
                lieAction.time = 0;
                lieAction.setEffectiveWeight(1.0);
                lieAction.fadeIn(0.25);
                lieAction.play();
                this.currentAction = lieAction;
                this._updateStatusUI();
                return;
            }
        }

        if (gait === 'standUp') {
            const wasRecumbent = (prevAction === this.actions['lyingSternal'] || prevAction === this.actions['lying'] || prevAction === this.actions['downerCow']);
            const upAction = this.actions['standUp'];
            if (upAction) {
                if (prevAction && prevAction !== upAction) prevAction.fadeOut(0.25);
                upAction.reset();
                upAction.setLoop(THREE.LoopOnce, 1);
                upAction.clampWhenFinished = true;
                upAction.paused = false;
                // Als de koe al stond, start de opsta-animatie pas vanaf het laatste kwart (eindstand) in plaats van de bodemdip
                upAction.time = wasRecumbent ? 0 : upAction.getClip().duration * 0.70;
                upAction.setEffectiveWeight(1.0);
                upAction.fadeIn(0.25);
                upAction.play();
                this.currentAction = upAction;
                this._updateStatusUI();
                return;
            }
        }

        if (gait === 'lyingSternal' || gait === 'lying' || gait === 'lyingLateral' || gait === 'lyingSleep' || gait === 'downerCow' || gait === 'lyingSleepFlank') {
            // Reset botten die niet in de lyingSternal-subclip zitten naar hun basisstand
            ['jaw', 'tongue1', 'tongue2', 'tongue3', 'eyelidL', 'eyelidR', 'earL', 'earR', 'shoulderFL', 'shoulderFR'].forEach(k => {
                const b = this.bones[k];
                if (b && b._baseQuat) {
                    b.quaternion.copy(b._baseQuat);
                    b._procDirty = false;
                }
            });
            if (this._dirtyBones) this._dirtyBones.length = 0;
            const sternalAction = this.actions['lyingSternal'] || this.actions['lying'] || this.actions['downerCow'];
            if (sternalAction) {
                if (prevAction && prevAction !== sternalAction) {
                    prevAction.fadeOut(0.35);
                    sternalAction.reset();
                    sternalAction.setLoop(THREE.LoopRepeat, Infinity);
                    sternalAction.paused = false;
                    sternalAction.setEffectiveWeight(1.0);
                    sternalAction.fadeIn(0.35);
                    sternalAction.play();
                } else {
                    sternalAction.setLoop(THREE.LoopRepeat, Infinity);
                    sternalAction.enabled = true;
                    sternalAction.paused = false;
                    sternalAction.setEffectiveWeight(1.0);
                    if (!sternalAction.isRunning()) sternalAction.play();
                }
                this.currentAction = sternalAction;
                this._updateStatusUI();
                return;
            }
        }

        const nextAction = this.actions[targetKey] || this.actions['idle'] || this.actions['walk'];
        if (nextAction) {
            let timeScale = 1.0;
            if (targetKey === 'walk' || targetKey === 'walkSlow' || targetKey === 'trot' || targetKey === 'gallopPlay' || targetKey === 'backingUp') {
                timeScale = this._computeTimeScale();
            }
            nextAction.setEffectiveTimeScale(timeScale);

            if (nextAction !== prevAction) {
                nextAction.setLoop(THREE.LoopRepeat, Infinity);
                nextAction.enabled = true;
                if (prevAction) {
                    prevAction.fadeOut(0.35);
                }
                nextAction.reset();
                nextAction.setEffectiveWeight(1.0);
                nextAction.fadeIn(0.35);
                nextAction.play();

                this.currentAction = nextAction;
            }
        }

        // In ALLE gevallen blijft de echte melkkoe zichtbaar
        if (this.model) {
            this.model.visible = true;
            this.model.position.set(0, 0, 0);
            this.model.rotation.set(0, 0, 0);
        }
        if (this.lyingModel) this.lyingModel.visible = false;
        if (this.eatingModel) this.eatingModel.visible = false;

        this._updateStatusUI();
    }

    onLamenessChanged() {
        if (this.currentAction && (this.state.gait === 'walk' || this.state.gait === 'walkSlow' || this.state.gait === 'trot')) {
            this.currentAction.setEffectiveTimeScale(this._computeTimeScale());
        }
        this._updateStatusUI();
    }

    _computeTimeScale() {
        const baseSpeed = this.state.walkSpeed;
        const score = this.state.locomotionScore;
        const speedFactor = 1.0 - (score - 1.0) * 0.11;
        const parity = this.state.parity !== undefined ? this.state.parity : 2;
        // Oudere, zwaardere meerkalfskoeien stappen rustiger; jeugdige vaarzen vlotter
        const ageSpeedMod = (parity === 0) ? 1.08 : (parity >= 4 ? 0.88 : 1.0);
        if (this.state.gait === 'walkSlow') return Math.max(0.20, baseSpeed * 0.58 * speedFactor * ageSpeedMod);
        if (this.state.gait === 'trot') return Math.max(0.4, baseSpeed * 1.75 * speedFactor * ageSpeedMod);
        if (this.state.gait === 'gallopPlay') return Math.max(0.5, baseSpeed * 2.1);
        if (this.state.gait === 'backingUp') return Math.max(0.2, baseSpeed * 0.6);
        return Math.max(0.25, baseSpeed * speedFactor * ageSpeedMod);
    }

    /**
     * Berekent temporele asymmetrie (cadence warp) bij kreupelheid:
     * De koe versnelt door de pijnlijke standfase ("hurry off the lame leg")
     * en leunt beduidend langer op de gezonde contralaterale poot ("lingering on the sound leg").
     */
    _computeCadenceWarp(cycle) {
        const hScores = this.state.hoofScores;
        if (!hScores) return 1.0;

        const sev = {
            FL: (hScores.FL - 1.0) / 4.0,
            FR: (hScores.FR - 1.0) / 4.0,
            HL: (hScores.HL - 1.0) / 4.0,
            HR: (hScores.HR - 1.0) / 4.0,
        };
        const maxSev = Math.max(sev.FL, sev.FR, sev.HL, sev.HR);
        if (maxSev <= 0.001) return 1.0;

        let warp = 1.0;

        ['FL', 'FR', 'HL', 'HR'].forEach(leg => {
            const s = sev[leg];
            if (s <= 0.001) return;

            const impactPhase = GAIT_STRIKE_PHASES[leg];
            let stanceT = (cycle - impactPhase + 1.0) % 1.0;

            // Pijnlijke poot in standfase: koe versnelt ("hurry off the lame leg")
            if (stanceT < 0.38) {
                const rushPulse = Math.sin((stanceT / 0.38) * Math.PI);
                warp += rushPulse * s * 0.65;
            }

            // Gezonde tegenoverliggende poot in standfase: koe leunt langer ("lingering on sound leg")
            const oppLeg = (leg === 'FL' ? 'FR' : (leg === 'FR' ? 'FL' : (leg === 'HL' ? 'HR' : 'HL')));
            const oppImpact = GAIT_STRIKE_PHASES[oppLeg];
            let oppStanceT = (cycle - oppImpact + 1.0) % 1.0;
            if (oppStanceT < 0.45) {
                const lingerPulse = Math.sin((oppStanceT / 0.45) * Math.PI);
                warp -= lingerPulse * s * 0.35;
            }
        });

        return Math.max(0.40, Math.min(2.10, warp));
    }

    turn90(direction = 'left') {
        const delta = direction === 'left' ? Math.PI / 2 : -Math.PI / 2;
        const opts = this.poseOptions || {};
        const group = opts.group || this.cowGroup;
        const cow = opts.cow || (group && group.userData && group.userData.cow);
        if (cow) {
            if (cow.targetRotY === undefined) cow.targetRotY = cow.group.rotation.y;
            cow.targetRotY += delta;
        } else if (group) {
            group.rotation.y += delta;
        }
        this.onTurn(direction);
    }

    onTurn(direction = 'left') {
        if (this.state.gait === 'idle' || this.state.gait === 'idleRest') {
            const prevGait = this.state.gait;
            this.setGait('walk');
            this._turnReturnGait = prevGait;
            this._turnReturnTimer = 1.2;
        } else if (this._turnReturnTimer > 0 && this._turnReturnGait) {
            // Verleng de draaiwandeling bij snelle vervolgklik (bijv. 2x 90°)
            this._turnReturnTimer = 1.2;
        }
    }

    setDownerCow(enable = true) {
        if (enable) {
            this.setGait('downerCow');
        } else {
            this.setGait('standUp');
        }
    }

    getIKTargets() { return this.ikTargets; }

    // ═══════════════════════════════════════════════════════════════════════════
    // HOOFD UPDATE LUS PER FRAME
    // ═══════════════════════════════════════════════════════════════════════════

    update(dt) {
        this.time += dt;

        // 0. Reset procedurele botten naar hun basispositie om accumulatie te voorkomen
        this._resetProceduralBones();

        // 0b. Deterministic dt-timer voor turn90 terugkeer naar rusthouding
        if (this._turnReturnTimer > 0) {
            this._turnReturnTimer -= dt;
            if (this._turnReturnTimer <= 0) {
                this._turnReturnTimer = 0;
                const retGait = this._turnReturnGait;
                this._turnReturnGait = null;
                if (retGait && this.state.gait === 'walk') {
                    this.setGait(retGait);
                }
            }
        }

        // 1. Loopcyclus fase voortgang
        this._updateWalkPhase(dt);

        // 2. Fysiologie & Zoötechniek: Ademhaling, Conformatie, Oogleden
        this._applyZootechnicalConformation(dt);
        this._applyBreathing(dt);
        if (this.state.enableEyelidBlink) this._applyBlinking(dt);

        // 3. Gangwerk & Locomotiescores (Sprecher 1-5)
        this._applyLocomotionVarieties(dt);

        // 4. Anatomische Kinetica (research.md)
        this._applyAnatomicalKinetics(dt);

        // 5. Fysieke Transities & Lighoudingen
        this._applyTransitionsAndPostures(dt);

        // 6. Micro-gedragingen & Ethologie
        this._applyComprehensiveEthology(dt);

        // 7. Veer-fysica
        this._applyPhysics(dt);

        // 8. Klauw & Hoef Grondzekering (Voorkomt dat linksachter door het grondvlak zakt)
        this._applyGroundContactGuard(dt);

        // 8b. Bewaar post-procedurele quaternionen voor accumulatievrije frame-herstel
        this._commitProceduralBones();

        // 9. Telemetrie & UI
        this._updateStatusUI();
    }

    _updateWalkPhase(dt) {
        const walkAction = this.actions['walk'];
        const isLocoGait = (this.state.gait === 'walk' || this.state.gait === 'walkSlow' || this.state.gait === 'trot' || this.state.gait === 'gallopPlay' || this.state.gait === 'backingUp');
        const activeLoco = (this.currentAction && isLocoGait) ? this.currentAction : walkAction;
        const cadenceMod = this._computeCadenceWarp(this.walkCyclePhase);
        const mountSlowdown = this._mountBlend ? (1.0 - 0.70 * this._mountBlend) : 1.0;
        if (activeLoco && activeLoco.isRunning()) {
            const clipDur = activeLoco.getClip().duration || 1.42;
            this.walkCyclePhase = (activeLoco.time / clipDur) % 1.0;
            if (isLocoGait) {
                const effectiveScale = this._computeTimeScale() * (this.state.gait === 'walk' || this.state.gait === 'walkSlow' || this.state.gait === 'trot' ? cadenceMod : 1.0) * mountSlowdown;
                activeLoco.setEffectiveTimeScale(effectiveScale);
            }
        } else {
            const freq = (this.state.gait === 'trot' ? 1.6 : (this.state.gait === 'gallopPlay' ? 2.2 : 0.85)) * this.state.walkSpeed * cadenceMod * mountSlowdown;
            this.walkCyclePhase = (this.walkCyclePhase + dt * freq) % 1.0;
        }
        this.telemetry.cyclePhase = this.walkCyclePhase;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 1. LOCOMOTIE, SPEL & KREUPELHEID
    // ═══════════════════════════════════════════════════════════════════════════

    _applyLocomotionVarieties(dt) {
        const gait = this.state.gait;
        const cycle = this.walkCyclePhase;

        // ── A. Koeiendans / Speels Bokken (Spring Pasture Play Behavior) ──────
        if (gait === 'gallopPlay') {
            const suppress = this._mountBlend ? (1.0 - this._mountBlend) : 1.0;
            const leap = Math.sin(cycle * Math.PI * 2) * suppress;
            // RigRoot.position ligt in parent Armature-ruimte waar -Z gelijk is aan wereld +Y (omhoog):
            // Basis-lift (-4.0 cm) neutraliseert de ruwe clip-dip; verticale sprong tot +0.20m
            if (this.bones.root) this.bones.root.position.z = -4.0 - Math.max(0, leap) * 16;

            // Kop iets omlaag en licht oprichten tijdens sprong
            this._applyAnatomicalRot('neck1', (0.24 + leap * 0.12) * suppress, 0, 0);
            this._applyAnatomicalRot('head', -0.14 * suppress, 0, 0);

            // Achterhand bokt omhoog & achterpoten schoppen naar achteren met brede klaring in galop
            const buck = Math.max(0, leap) * 0.30 * suppress;
            const gallopClearance = (0.09 + buck * 0.12) * suppress;
            this._applyAnatomicalRot('pelvis', buck * 0.15, 0, 0);
            this._applyAnatomicalRot('spine1', -buck * 0.08, 0, 0);
            this._applyAnatomicalRot('upperLegHL', -buck * 0.38,  gallopClearance, 0);
            this._applyAnatomicalRot('upperLegHR', -buck * 0.38, -gallopClearance, 0);
            this._applyAnatomicalRot('lowerLegHL', -buck * 0.18, 0, 0);
            this._applyAnatomicalRot('lowerLegHR', -buck * 0.18, 0, 0);

            // Staart vrolijk omhoog gekruld over de rug
            this._applyAnatomicalRot('tail0', 0.85 * suppress, 0, 0);
            this._applyAnatomicalRot('tail1', 0.65 * suppress, 0, 0);
            return;
        } else {
            if (this.bones.root) this.bones.root.position.set(0, 0, 0);
        }

        // ── B. Achteruitlopen (Backing Up) ───────────────────────────────────
        if (gait === 'backingUp') {
            this._applyAnatomicalRot('neck1', -0.18, 0, 0);
            this._applyAnatomicalRot('head', -0.12, 0, 0);
            const reversePhase = 1.0 - cycle;
            this._applyAnatomicalRot('upperLegFL', Math.sin(reversePhase * Math.PI * 2) * 0.16, 0, 0);
            this._applyAnatomicalRot('upperLegFR', Math.sin((reversePhase + 0.5) * Math.PI * 2) * 0.16, 0, 0);
            return;
        }

        // ── C. Ruststand / 3-Potenstand (Cocked Hock Standing) ───────────────
        if (gait === 'idleRest') {
            // Eén achterpoot (RA) rust op de teen (aangetipt), gewicht op andere 3 poten
            this._applyAnatomicalRot('pelvis', 0, 0, 0.04);
            this._applyAnatomicalRot('upperLegHR', -0.06, 0, 0);
            this._applyAnatomicalRot('lowerLegHR', 0.22, 0, 0);
            this._applyAnatomicalRot('pasternHR', -0.16, 0, 0);
            this._applyStandingLameness();
            return;
        }

        // ── D. Voerhek Vreten (Eating at feed bunk) ───────────────────────────
        if (gait === 'eatingBunk') {
            // De 'eating'-clip buigt hals/kop al richting voerhekhoogte; subtiele reik & kauwbeweging
            const reach = Math.sin(this.time * 1.5) * 0.06;
            this._applyAnatomicalRot('neck1', 0.08 + reach * 0.5, 0, 0);
            this._applyAnatomicalRot('head', -0.04, Math.sin(this.time * 2.0) * 0.10, 0);
            this._applyAnatomicalRot('jaw',   0.12 + Math.sin(this.time * 4.5) * 0.08, 0, 0);
            return;
        }

        // ── E. Drinken (Drinking at trough) ──────────────────────────────────
        if (gait === 'drinking') {
            // De 'drinking'-clip brengt de snuit omlaag richting waterbak; subtiele dip + slikgolf
            this._applyAnatomicalRot('neck1', 0.04, 0, 0);
            this._applyAnatomicalRot('head',  0.02, 0, 0);
            // Zuigende slikgolf
            const suck = Math.sin(this.time * 3.5) * 0.06;
            this._applyAnatomicalRot('jaw',   0.08 + suck, 0, 0);
            this._applyAnatomicalRot('neck2', suck * 0.4, 0, 0);
            return;
        }

        // ── F. Lopen & Draven met Sprecher Kreupelheidsscores (1-5) ───────────
        if (gait === 'walk' || gait === 'walkSlow' || gait === 'trot') {
            // Symmetriseer paslengte voorpoten zuiver op de sagittale Z-as (pitch).
            // In de bronclip reikte links verder dan rechts; deze subtiele trim
            // harmoniseert beide paslengtes zonder de benen naar binnen te knikken (geen X-benen).
            const cycle = this.walkCyclePhase;
            const flSwing = Math.sin((cycle - GAIT_STRIKE_PHASES.FL) * Math.PI * 2);
            const frSwing = Math.sin((cycle - GAIT_STRIKE_PHASES.FR) * Math.PI * 2);
            this._applyAnatomicalRot('upperLegFL',  flSwing * 0.18, 0, 0);
            this._applyAnatomicalRot('upperLegFR', -frSwing * 0.18, 0, 0);

            this._applyLamenessModel(dt);
        } else if (gait === 'idle' || gait === 'idleRest') {
            this._applyStandingLameness();
        }
    }

    _applyLamenessModel(dt) {
        const hScores = this.state.hoofScores || { FL: 1.0, FR: 1.0, HL: 1.0, HR: 1.0 };
        const sev = {
            FL: (hScores.FL - 1.0) / 4.0,
            FR: (hScores.FR - 1.0) / 4.0,
            HL: (hScores.HL - 1.0) / 4.0,
            HR: (hScores.HR - 1.0) / 4.0,
        };
        const maxSev = Math.max(sev.FL, sev.FR, sev.HL, sev.HR);
        const meanSev = (sev.FL + sev.FR + sev.HL + sev.HR) / 4.0;
        const cycle = this.walkCyclePhase;

        // ── 1. Duty Cycles per Hoef (Flower & Weary 2006) ─────────────────────
        const baseDuty = 0.62;
        ['FL', 'FR', 'HL', 'HR'].forEach(leg => {
            const oppLeg = (leg === 'FL' ? 'FR' : (leg === 'FR' ? 'FL' : (leg === 'HL' ? 'HR' : 'HL')));
            const ownSev = sev[leg];
            const oppSev = sev[oppLeg];
            if (ownSev > 0) {
                this.telemetry.dutyCycles[leg] = Math.max(0.18, baseDuty - ownSev * 0.44);
            } else if (oppSev > 0) {
                this.telemetry.dutyCycles[leg] = Math.min(0.74, baseDuty + oppSev * 0.12);
            } else {
                this.telemetry.dutyCycles[leg] = baseDuty;
            }
        });

        // ── 2. Bodemreactiekracht % Relatieve Last (van der Tol et al. 2002) ──
        this.telemetry.grfRelief = {
            FL: Math.round((1.0 - sev.FL * 0.48) * 100),
            FR: Math.round((1.0 - sev.FR * 0.48) * 100),
            HL: Math.round((1.0 - sev.HL * 0.48) * 100),
            HR: Math.round((1.0 - sev.HR * 0.48) * 100),
        };

        if (maxSev <= 0.001) {
            this.telemetry.headNodDeg = 0;
            this.telemetry.spineArchDeg = 0;
            this.telemetry.abductionDeg = 0;
            this.telemetry.pelvicTiltDeg = 0;
            return;
        }

        // ── 3. Rugboog / Kyfose (Sprecher et al. 1997) ───────────────────────
        // Lumbale kromming stijgt met maximale hoefscore plus cumulatieve pijn:
        // pelvis -rz (achterhand iets ingetrokken) + spine1..3 +rz (lumbale welving omhoog) + chest -rz compensatie
        const arch = (maxSev * 0.82 + meanSev * 0.32) * 0.18;
        this._applyAnatomicalRot('pelvis', -arch * 0.90, 0, 0);
        this._applyAnatomicalRot('spine1',  arch * 0.25, 0, 0);
        this._applyAnatomicalRot('spine2',  arch * 0.65, 0, 0);
        this._applyAnatomicalRot('spine3',  arch * 0.45, 0, 0);
        this._applyAnatomicalRot('chest',  -arch * 0.45, 0, 0);
        this.telemetry.spineArchDeg = arch * (180 / Math.PI);

        // ── 4. Kopknik & Lichaamsinzinking ("Down on Sound" & Body Dip) ────────
        // Veterinaire gouden regel: "Down on sound" — het hoofd en lichaam zakken zwaar
        // in bij belasting van het gezonde been, en schieten omhoog bij de pijnlijke voorpoot.
        let totalNod = 0;
        let lateralSwayX = 0;
        let lateralRoll = 0;
        let bodyDip = 0;

        const getPulse = (phaseTarget) => {
            let dist = (cycle - phaseTarget + 1.0) % 1.0;
            if (dist > 0.5) dist -= 1.0;
            return Math.exp(-(dist * dist) / 0.016);
        };

        ['FL', 'FR', 'HL', 'HR'].forEach(leg => {
            const s = sev[leg];
            if (s <= 0.001) return;

            const impactLame = GAIT_STRIKE_PHASES[leg];
            const pulseLame = getPulse(impactLame);

            const isLeft = (leg === 'FL' || leg === 'HL');
            const oppSideLeg = (leg === 'FL' ? 'FR' : (leg === 'FR' ? 'FL' : (leg === 'HL' ? 'HR' : 'HL')));
            const impactSound = GAIT_STRIKE_PHASES[oppSideLeg];
            const pulseSound = getPulse(impactSound);

            if (leg === 'FL' || leg === 'FR') {
                // VOORBEEN KREUPELHEID:
                // Kop schiet krachtig OMHOOG (negatieve pitch / -rz) op de pijnlijke voorhoef:
                totalNod -= s * pulseLame * 0.52;
                // Kop en schoft zakken diep OMLAAG ("Down on sound", positieve pitch / +rz) op de gezonde voorhoef:
                totalNod += s * pulseSound * 0.46;

                // Lichaamsinzinking (Body dip) over de gezonde voorpoot:
                bodyDip -= s * pulseSound * 0.048;
                bodyDip += s * pulseLame * 0.024; // recoil omhoog

                // Schouderval: gezonde schouder zakt, zere schouder ontlast
                const soundShoulder = (leg === 'FL') ? 'shoulderFR' : 'shoulderFL';
                const lameShoulder  = (leg === 'FL') ? 'shoulderFL' : 'shoulderFR';
                this._applyAnatomicalRot(soundShoulder,  pulseSound * s * 0.08, 0, 0);
                this._applyAnatomicalRot(lameShoulder,  -pulseLame  * s * 0.08, 0, 0);

                // Laterale massa-uitwijking weg van de pijnlijke klauw (naar gezonde zijde: +X = links, -X = rechts):
                const rollSign = isLeft ? 1 : -1;
                lateralSwayX += -rollSign * s * pulseLame * 0.030; // links kreupel -> naar rechts (-X)
                lateralRoll  +=  rollSign * s * pulseLame * 0.055; // bovenkant helt naar rechts (+roll)
            } else {
                // ACHTERBEEN KREUPELHEID:
                // Kop duikt OMLAAG (+pitch / +rz) op de pijnlijke achterhoef om gewicht naar de voorhand te trekken:
                totalNod += s * pulseLame * 0.44;
                // Kop herstelt op het gezonde achterbeen:
                totalNod -= s * pulseSound * 0.22;

                // Bekkendaling & Inzinking over het gezonde achterbeen:
                bodyDip -= s * pulseSound * 0.040;
                bodyDip += s * pulseLame * 0.020;

                // Coxitis hike (bekken trekt omhoog aan zere zijde, zakt door aan gezonde zijde):
                const rollSign = isLeft ? 1 : -1;
                lateralSwayX += -rollSign * s * pulseLame * 0.032; // links kreupel -> naar rechts (-X)
                lateralRoll  +=  rollSign * s * pulseLame * 0.065; // +roll tilt linkerheup omhoog
            }
        });

        // Bilaterale voorbeenkreupelheid: hals wordt permanent laag en stijf gehouden (eierenlopen)
        if (sev.FL > 0.25 && sev.FR > 0.25) {
            totalNod += (sev.FL + sev.FR) * 0.16; // naar beneden gestrekt
        }

        this._applyAnatomicalRot('neck1', totalNod * 0.48, 0, 0);
        this._applyAnatomicalRot('neck2', totalNod * 0.32, 0, 0);
        this._applyAnatomicalRot('head',  totalNod * 0.28, 0, -lateralRoll * 0.3);

        // Zwaartepunt verplaatsing (inzinken / hinken):
        if (this.bones.root) {
            // RigRoot.position ligt in Armature-ruimte: -Z = wereld +Y (omhoog), +X = wereld +X (links)
            this.bones.root.position.z += -bodyDip * 100;
            this.bones.root.position.x += lateralSwayX * 100;
        }
        this._applyAnatomicalRot('pelvis', 0, 0, lateralRoll);
        this._applyAnatomicalRot('chest',  0, 0, lateralRoll * 0.6);
        this.telemetry.headNodDeg = totalNod * (180 / Math.PI);

        // ── 5. Standfase Ontlasting per Hoef (Flower & Weary 2006; Sprecher 1997) ──
        // Biomechanisch correct: de ontlasting van een pijnlijke poot in standfase
        // wordt primair uitgedrukt door verminderde contacttijd (duty cycle / cadence warp),
        // opwaartse kopknik (front) en bekkenkanteling/coxitis hike (hind).
        // De poot zelf blijft natuurgetrouw op de bodem staan en vouwt NOOIT naar binnen.

        // ── 6. Abductie Buitenklauw op de Achterpoten (van der Tol et al. 2003) ──
        let totalAbductDeg = 0;
        ['HL', 'HR'].forEach(leg => {
            const s = sev[leg];
            if (s <= 0.001) return;
            const impactPhase = GAIT_STRIKE_PHASES[leg];
            let stanceT = (cycle - impactPhase + 1.0) % 1.0;
            if (stanceT >= 0.38) {
                const swingNorm = (stanceT - 0.38) / 0.62;
                const abduct = Math.sin(swingNorm * Math.PI) * s * 0.22;
                const sideSign = (leg === 'HL') ? 1 : -1;
                const boneKey = (leg === 'HL') ? 'upperLegHL' : 'upperLegHR';
                this._applyAnatomicalRot(boneKey, 0, sideSign * abduct, 0);
                totalAbductDeg = Math.max(totalAbductDeg, Math.abs(abduct * (180 / Math.PI)));
            }
        });
        this.telemetry.abductionDeg = totalAbductDeg;

        // ── 7. Bekken-Invalshoek (Pelvic Tilt) ────────────────────────────────
        const rearDiff = sev.HL - sev.HR;
        const frontDiff = sev.FL - sev.FR;
        const netTilt = (rearDiff * 0.07 + frontDiff * 0.04) * Math.sin(cycle * Math.PI * 2);
        this._applyAnatomicalRot('pelvis', 0, 0, netTilt);
        this.telemetry.pelvicTiltDeg = (lateralRoll + netTilt) * (180 / Math.PI);
    }

    setHoofScore(leg, score) {
        if (!this.state.hoofScores) this.state.hoofScores = { FL: 1, FR: 1, HL: 1, HR: 1 };
        this.state.hoofScores[leg] = score;
        this.state.locomotionScore = Math.max(...Object.values(this.state.hoofScores));
        this.state.lameLeg = leg;
        this.onLamenessChanged();
    }

    setLamenessPreset(preset) {
        if (!this.state.hoofScores) this.state.hoofScores = { FL: 1, FR: 1, HL: 1, HR: 1 };
        switch(preset) {
            case 'healthy':
                this.state.hoofScores = { FL: 1.0, FR: 1.0, HL: 1.0, HR: 1.0 };
                break;
            case 'single_fl':
                this.state.hoofScores = { FL: 3.5, FR: 1.0, HL: 1.0, HR: 1.0 };
                break;
            case 'single_hl':
                this.state.hoofScores = { FL: 1.0, FR: 1.0, HL: 4.0, HR: 1.0 };
                break;
            case 'bilateral_hind':
                this.state.hoofScores = { FL: 1.0, FR: 1.0, HL: 3.5, HR: 3.5 };
                break;
            case 'bilateral_front':
                this.state.hoofScores = { FL: 3.5, FR: 3.5, HL: 1.0, HR: 1.0 };
                break;
            case 'all_four': // Laminitis / Diffuse bevangenheid
                this.state.hoofScores = { FL: 4.0, FR: 4.0, HL: 4.0, HR: 4.0 };
                break;
        }
        this.state.locomotionScore = Math.max(...Object.values(this.state.hoofScores));
        this.onLamenessChanged();
    }

    _applyStandingLameness() {
        const hScores = this.state.hoofScores || { FL: 1.0, FR: 1.0, HL: 1.0, HR: 1.0 };
        const maxScore = Math.max(...Object.values(hScores));
        if (maxScore >= 3.0) {
            // Sprecher et al. (1997): Score 1 & 2 zijn vlak in stand; rugboog in stilstand treedt pas op vanaf score 3
            const arch = (maxScore - 2.0) / 3.0 * 0.16;
            this._applyAnatomicalRot('pelvis', -arch * 0.90, 0, 0);
            this._applyAnatomicalRot('spine1',  arch * 0.25, 0, 0);
            this._applyAnatomicalRot('spine2',  arch * 0.65, 0, 0);
            this._applyAnatomicalRot('spine3',  arch * 0.45, 0, 0);
            this._applyAnatomicalRot('chest',  -arch * 0.45, 0, 0);
            this.telemetry.spineArchDeg = arch * (180 / Math.PI);

            // Bekken kantelt licht weg van de pijnlijkste poot om gewicht te verplaatsen
            const rearDiff = (hScores.HL || 1) - (hScores.HR || 1);
            if (Math.abs(rearDiff) > 0.4) {
                const sideSign = rearDiff > 0 ? 1 : -1;
                this._applyAnatomicalRot('pelvis', 0, 0, sideSign * Math.abs(rearDiff) * 0.025);
            }
        } else {
            // Score 1 en 2: ruglijn is vlak in stand
            this.telemetry.spineArchDeg = 0;
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 2. ANATOMISCHE KINETICA (research.md)
    // ═══════════════════════════════════════════════════════════════════════════

    _applyAnatomicalKinetics(dt) {
        const cycle = this.walkCyclePhase;
        const isWalking = (this.state.gait === 'walk' || this.state.gait === 'trot');

        // 1. Scapula Synsarcosis (dorsale glijbeweging over de ribbenwand)
        if (this.state.enableSynsarcosis && isWalking) {
            const flStance = Math.sin((cycle - GAIT_STRIKE_PHASES.FL + 1.0) % 1.0 * Math.PI * 2);
            const frStance = Math.sin((cycle - GAIT_STRIKE_PHASES.FR + 1.0) % 1.0 * Math.PI * 2);

            if (this.bones.shoulderFL && this.bones.shoulderFL._basePos) {
                const c = this.bones.shoulderFL;
                c.position.y = c._basePos.y * (c.scale ? c.scale.y : 1) - Math.max(0, flStance) * 4.0;
                this._applyAnatomicalRot('shoulderFL', flStance * 0.05, 0, 0);
            }
            if (this.bones.shoulderFR && this.bones.shoulderFR._basePos) {
                const c = this.bones.shoulderFR;
                c.position.y = c._basePos.y * (c.scale ? c.scale.y : 1) - Math.max(0, frStance) * 4.0;
                this._applyAnatomicalRot('shoulderFR', frStance * 0.05, 0, 0);
            }
        }

        // 2. Reciproque Apparaat van de Achterhand (Reciprocal Apparatus / Apparatus Reciprocus)
        // Knie (stifle) en spronggewricht (hock/tarsus) buigen en strekken anatomisch gekoppeld
        if (this.state.enableReciprocal && isWalking) {
            const hlCycle = (cycle - GAIT_STRIKE_PHASES.HL + 1.0) % 1.0;
            const hrCycle = (cycle - GAIT_STRIKE_PHASES.HR + 1.0) % 1.0;
            // Flexie tijdens zwaaifase (swing), extensie tijdens standfase (stance)
            const hlFlex = Math.sin(hlCycle * Math.PI * 2);
            const hrFlex = Math.sin(hrCycle * Math.PI * 2);

            if (hlFlex > 0) {
                // Synchrone flexie van knie en hak
                this._applyAnatomicalRot('lowerLegHL', hlFlex * 0.04, 0, 0);
                this._applyAnatomicalRot('pasternHL', -hlFlex * 0.04, 0, 0);
            }
            if (hrFlex > 0) {
                this._applyAnatomicalRot('lowerLegHR', hrFlex * 0.04, 0, 0);
                this._applyAnatomicalRot('pasternHR', -hrFlex * 0.04, 0, 0);
            }
        }

        // 3. Kogelgewricht Doorvering (Fetlock Spring Dynamics)
        // Elastische doorvering van het koot-/kogelgewricht bij grondimpact (Mulling et al.)
        if (this.state.enableFetlockSpring) {
            ['FL', 'FR', 'HL', 'HR'].forEach(leg => {
                const spring = this.springs[`fetlock${leg}`];
                if (!spring) return;

                let targetFlex = 0;
                if (isWalking) {
                    const legPhase = GAIT_STRIKE_PHASES[leg];
                    const stanceT = (cycle - legPhase + 1.0) % 1.0;
                    // Maximale doorvering halverwege de standfase (0.1 - 0.35)
                    if (stanceT > 0.05 && stanceT < 0.40) {
                        const strikePeak = Math.sin(((stanceT - 0.05) / 0.35) * Math.PI);
                        targetFlex = strikePeak * 0.08;
                    }
                } else if (this.state.gait === 'idle' || this.state.gait === 'idleRest') {
                    // Rustige statische kogelvering
                    targetFlex = 0.02;
                }

                spring.setTarget(targetFlex);
                const currentFlex = spring.update(dt);
                const pasternKey = (leg === 'FL' ? 'pasternFL' : (leg === 'FR' ? 'pasternFR' : (leg === 'HL' ? 'pasternHL' : 'pasternHR')));
                this._applyAnatomicalRot(pasternKey, -currentFlex, 0, 0);
            });
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 3. BIOMECHANISCHE TRANSITIES & AUTHENTIEKE LIGHOUDINGEN
    // ═══════════════════════════════════════════════════════════════════════════

    _applyTransitionsAndPostures(dt) {
        if (!this.model) return;
        this.model.position.set(0, 0, 0);
        this.model.visible = true;
        if (this.lyingModel) this.lyingModel.visible = false;
        if (this.eatingModel) this.eatingModel.visible = false;

        const gait = this.state.gait;
        const isSternal = (gait === 'lyingSternal' || gait === 'lying');
        const isFlankSleep = (gait === 'lyingSleepFlank');
        const isDowner = (gait === 'downerCow' || gait === 'downer' || gait === 'fallen');
        const isLateral = (gait === 'lyingLateral' || gait === 'lyingSleep');
        const isRecumbent = (isSternal || isFlankSleep || isDowner || isLateral || gait === 'lieDown');

        if (this.sleepFlankFactor === undefined) this.sleepFlankFactor = 0;
        if (this.downerFactor === undefined) this.downerFactor = 0;
        if (this.boxHangingFactor === undefined) this.boxHangingFactor = 0;

        if (!isRecumbent) {
            // Staande/lopende gangen mogen nooit met zijligging-kanteling of opstaande slaap/downer-kromming lekken
            this.lateralLyingFactor = 0;
            this.model.rotation.z = 0;
            if (gait === 'standUp') {
                this.sleepFlankFactor += (0.0 - this.sleepFlankFactor) * Math.min(1.0, dt * 6.0);
                this.downerFactor += (0.0 - this.downerFactor) * Math.min(1.0, dt * 6.0);
            } else {
                this.sleepFlankFactor = 0;
                this.downerFactor = 0;
            }
        } else {
            this.boxHangingFactor = 0;
        }

        // 1. Borstligging (Sternal Recumbency): Ritmische borstademhaling
        if (isSternal) {
            const breath = Math.sin(this.time * 2.2) * 0.012;
            this._applyAnatomicalRot('chest', breath, 0, 0);
        }

        // 2. REM-slaap: Borstligging met kop op de flank (Jan Hulsen Koesignalen: 30-45 min per dag)
        // Wacht bij terugkeer uit zijligging tot de romp weer rechtop op het borstbeen ligt
        const targetFlankSleep = (isFlankSleep && this.lateralLyingFactor < 0.08) ? 1.0 : 0.0;
        this.sleepFlankFactor += (targetFlankSleep - this.sleepFlankFactor) * Math.min(1.0, dt * 3.5);

        if (this.sleepFlankFactor > 0.005) {
            const sf = this.sleepFlankFactor;
            // Spines & borstkas buigen mee naar de linkerflank (-yaw = -ry)
            this._applyAnatomicalRot('spine1', 0, -sf * 0.10, 0);
            this._applyAnatomicalRot('spine2', 0, -sf * 0.18, 0);
            this._applyAnatomicalRot('spine3', 0, -sf * 0.16, 0);
            this._applyAnatomicalRot('chest',  0, -sf * 0.26, 0);

            // Cervicale wervels krullen natuurlijk achterlangs tegen de linkerflank (pitch=+rz, yaw=-ry, roll=rx)
            this._applyAnatomicalRot('neck1', sf * 0.06, -sf * 0.48, -sf * 0.05);
            this._applyAnatomicalRot('neck2', sf * 0.04, -sf * 0.45, -sf * 0.05);
            this._applyAnatomicalRot('neck3', sf * 0.02, -sf * 0.38, -sf * 0.04);
            this._applyAnatomicalRot('neck4', sf * 0.00, -sf * 0.30, -sf * 0.03);
            this._applyAnatomicalRot('head',  sf * 0.04, -sf * 0.42,  sf * 0.08);

            // Slappe oren in diepe REM-atonia (achter & neer)
            this._applyAnatomicalRot('earL', -sf * 0.20, -sf * 0.35, 0);
            this._applyAnatomicalRot('earR', -sf * 0.20, -sf * 0.35, 0);

            // Ogen volledig gesloten tijdens REM-slaap (+rz op oogleden)
            this._applyAnatomicalRot('eyelidL', sf * 1.15, 0, 0);
            this._applyAnatomicalRot('eyelidR', sf * 1.15, 0, 0);
        }

        // 3. Downer Koe (Melkziekte / Paresis Puerperalis / Hypocalcemia Stadium 2)
        const targetDowner = (isDowner && this.lateralLyingFactor < 0.08) ? 1.0 : 0.0;
        this.downerFactor += (targetDowner - this.downerFactor) * Math.min(1.0, dt * 3.5);

        if (this.downerFactor > 0.005) {
            const df = this.downerFactor;
            // Slappe paretische bekkentilt (spierzwakte en verminderde tonus in achterhand)
            this._applyAnatomicalRot('pelvis', 0, 0, df * 0.06);

            // Pathognomonische S-bocht van de cervicale wervelkolom bij melkziekte (Radostits & Blowey)
            // Nek knikt zijwaarts en zakt omlaag; kop rust zwaar en apathisch op de schouder/borstwand
            this._applyAnatomicalRot('neck1', df * 0.18,  df * 0.34,  df * 0.10);
            this._applyAnatomicalRot('neck2', df * 0.14,  df * 0.36,  df * 0.08);
            this._applyAnatomicalRot('neck3', df * 0.08, -df * 0.20, -df * 0.06);
            this._applyAnatomicalRot('head',  df * 0.22, -df * 0.18,  df * 0.14);

            // Bilaterale oorparalyse: koude, slappe afhangende oren
            this._applyAnatomicalRot('earL', -df * 0.25, -df * 0.45, 0);
            this._applyAnatomicalRot('earR', -df * 0.25, -df * 0.45, 0);

            // Doffe, halfgesloten comateuze ogen (+rz op oogleden)
            this._applyAnatomicalRot('eyelidL', df * 0.65, 0, 0);
            this._applyAnatomicalRot('eyelidR', df * 0.65, 0, 0);
        }

        // 4. Echte Zijligging (Lateral Recumbency)
        const targetLateral = isLateral ? 1.0 : 0.0;
        if (isRecumbent) {
            this.lateralLyingFactor += (targetLateral - this.lateralLyingFactor) * Math.min(1.0, dt * 3.5);
        }

        if (this.lateralLyingFactor > 0.005) {
            const lf = this.lateralLyingFactor;
            // Kanteling van de gehele romp plat op de ribbenwand (80 graden roll) + bodemhoogte-compensatie
            this.model.rotation.z = -lf * (Math.PI * 0.44);
            this.model.position.y = lf * 0.33;

            // Poten ontspannen los uitgestrekt over de vloer (swing = +rz)
            this._applyAnatomicalRot('upperLegFL', lf * 0.25, 0, 0);
            this._applyAnatomicalRot('upperLegFR', lf * 0.18, 0, 0);
            this._applyAnatomicalRot('upperLegHL', lf * 0.30, 0, 0);
            this._applyAnatomicalRot('upperLegHR', lf * 0.20, 0, 0);

            // Hals en kop ontspannen richting de vloer (links = -yaw omdat linkerflank op het stro ligt)
            this._applyAnatomicalRot('neck1', lf * 0.10, -lf * 0.18, lf * 0.15);
            this._applyAnatomicalRot('head',  lf * 0.08, -lf * 0.10, lf * 0.10);

            // Staart zakt ontspannen naar links (-yaw -> omlaag naar de vloer) i.p.v. omhoog te steken
            this._applyAnatomicalRot('tail0', -lf * 0.15, -lf * 0.32, 0);
            this._applyAnatomicalRot('tail1', -lf * 0.10, -lf * 0.22, 0);

            // Oren ontspannen op de vloer
            this._applyAnatomicalRot('earL', -lf * 0.15, -lf * 0.30, 0);
            this._applyAnatomicalRot('earR', -lf * 0.15, -lf * 0.30, 0);

            // Ogen gesloten in diepe zijligging
            this._applyAnatomicalRot('eyelidL', lf * 1.15, 0, 0);
            this._applyAnatomicalRot('eyelidR', lf * 1.15, 0, 0);
        } else if (!isLateral && this.model.rotation.z !== 0) {
            this.model.rotation.z = 0;
        }

        // 5. DeLaval Boxhangen / Wachtstand (Perching in cubicle: signaal van aarzeling, pijnlijke knieën of harde box)
        const isBoxHanging = (gait === 'boxHanging');
        const targetBoxHanging = isBoxHanging ? 1.0 : 0.0;
        if (!isRecumbent) {
            this.boxHangingFactor += (targetBoxHanging - this.boxHangingFactor) * Math.min(1.0, dt * 3.5);
        }

        if (this.boxHangingFactor > 0.01) {
            const bf = this.boxHangingFactor;
            // Kyfose in lendenwervels (met borstcompensatie), kop voorwaarts/alert gehouden, oren alert omhoog & voorwaarts
            this._applyAnatomicalRot('pelvis', -bf * 0.10, 0, 0);
            this._applyAnatomicalRot('spine1',  bf * 0.04, 0, 0);
            this._applyAnatomicalRot('spine2',  bf * 0.08, 0, 0);
            this._applyAnatomicalRot('spine3',  bf * 0.04, 0, 0);
            this._applyAnatomicalRot('chest',  -bf * 0.06, 0, 0);
            this._applyAnatomicalRot('neck1',  -bf * 0.10, 0, 0);
            this._applyAnatomicalRot('head',    bf * 0.12, 0, 0);
            this._applyAnatomicalRot('earL',    bf * 0.15, bf * 0.25, 0);
            this._applyAnatomicalRot('earR',    bf * 0.15, bf * 0.25, 0);
        }

        // 6. Hondenzit (Dog-sitting / Verlamming n. obturatorius)
        // Achterpoten blijven plat/geflankeerd op de vloer terwijl voorhand opgericht staat
        if (this.dogSittingFactor === undefined) this.dogSittingFactor = 0;
        const targetDogSitting = this.state.dogSitting ? 1.0 : 0.0;
        this.dogSittingFactor += (targetDogSitting - this.dogSittingFactor) * Math.min(1.0, dt * 3.5);

        if (this.dogSittingFactor > 0.01) {
            const dsf = this.dogSittingFactor;
            // Bekken omlaag naar vloer
            this._applyAnatomicalRot('pelvis', -dsf * 0.45, 0, 0);
            this._applyAnatomicalRot('spine1',  dsf * 0.20, 0, 0);
            this._applyAnatomicalRot('spine2',  dsf * 0.15, 0, 0);
            this._applyAnatomicalRot('chest',  -dsf * 0.10, 0, 0);
            // Achterpoten wijd uit elkaar gespreid (abductie en flexie)
            this._applyAnatomicalRot('upperLegHL', dsf * 0.35,  dsf * 0.25, 0);
            this._applyAnatomicalRot('upperLegHR', dsf * 0.35, -dsf * 0.25, 0);
            this._applyAnatomicalRot('lowerLegHL', dsf * 0.40, 0, 0);
            this._applyAnatomicalRot('lowerLegHR', dsf * 0.40, 0, 0);
            // Voorpoten schrap gezet
            this._applyAnatomicalRot('upperLegFL', -dsf * 0.10, 0, 0);
            this._applyAnatomicalRot('upperLegFR', -dsf * 0.10, 0, 0);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 4. MICRO-GEDRAG, ETHOLOGIE & PATHOLOGIE
    // ═══════════════════════════════════════════════════════════════════════════

    _applyComprehensiveEthology(dt) {
        const t = this.time;

        // Update overgangsblends voor ethologische hoofd-/halshoudingen vooraf
        if (this._threatBlend === undefined) this._threatBlend = 0.0;
        this._threatBlend = THREE.MathUtils.damp(this._threatBlend, this.state.headButtThreat ? 1.0 : 0.0, 4.0, dt);

        if (this._mountBlend === undefined) this._mountBlend = 0.0;
        this._mountBlend = THREE.MathUtils.damp(this._mountBlend, this.state.mounting ? 1.0 : 0.0, 3.5, dt);

        if (this._flehmenBlend === undefined) this._flehmenBlend = 0.0;
        this._flehmenBlend = THREE.MathUtils.damp(this._flehmenBlend, this.state.flehmen ? 1.0 : 0.0, 4.0, dt);

        if (this._bellowBlend === undefined) this._bellowBlend = 0.0;
        this._bellowBlend = THREE.MathUtils.damp(this._bellowBlend, this.state.bellowing ? 1.0 : 0.0, 4.0, dt);

        // Stabiliseer ambient hoofd-/halsdraaiing uit idle-clips wanneer een gerichte kop-ethologie actief is
        // (voorkomt dat loeien, bespringen, kopschudden, pijngezicht, flanklikken e.d. scheef op een rondkijk-keyframe worden opgeteld)
        const isIdleClip = (this.state.gait === 'idle' || this.state.gait === 'idleRest');
        let headStabilize = (this._mountBlend > 0.001) ? this._mountBlend : 0.0;
        if (isIdleClip) {
            headStabilize = Math.max(
                headStabilize,
                this._threatBlend,
                this._flehmenBlend,
                this._bellowBlend,
                (this.state.flankLicking || this.state.allogroomingActive || this.state.allogroomingReceiver ||
                 this.state.headAversion || this.state.socialSniffing || this.state.lethargic ||
                 this.state.heatStress || this.state.headShake || this.state.bovinePainFace) ? 1.0 : 0.0
            );
        }
        if (headStabilize > 0.001) {
            ['neck1', 'neck2', 'neck3', 'neck4', 'head'].forEach(k => {
                const bone = this.bones[k];
                if (bone && bone._baseQuat) {
                    this._markBoneProcedural(bone);
                    bone.quaternion.slerp(bone._baseQuat, headStabilize);
                }
            });
        }
        // Stabiliseer oren uit idle-clips wanneer procedurele oor-ethologie actief is (voorkomt 70° clip-asymmetrie)
        if (isIdleClip) {
            const bothEarStab = Math.max(
                this._threatBlend,
                (this.state.headShake || this.state.bovinePainFace || this.state.lethargic ||
                 this.state.heatStress || this.state.allogroomingReceiver || this.state.headAversion) ? 1.0 : 0.0
            );
            const earLStab = Math.max(bothEarStab, this.state.earFlickL ? 1.0 : 0.0);
            const earRStab = Math.max(bothEarStab, this.state.earFlickR ? 1.0 : 0.0);
            if (earLStab > 0.001 && this.bones.earL && this.bones.earL._baseQuat) {
                this._markBoneProcedural(this.bones.earL);
                this.bones.earL.quaternion.slerp(this.bones.earL._baseQuat, earLStab);
            }
            if (earRStab > 0.001 && this.bones.earR && this.bones.earR._baseQuat) {
                this._markBoneProcedural(this.bones.earR);
                this.bones.earR.quaternion.slerp(this.bones.earR._baseQuat, earRStab);
            }
        }

        // ── A. Herkauwen (50-70 bpm + slokdarmslik + Jan Hulsen Kauwslagenteller) ──
        const isComatoseOrAsleep = (this.state.gait === 'downerCow' || this.state.gait === 'downer' ||
                                    this.state.gait === 'lyingSleepFlank' || this.state.gait === 'lyingLateral');
        if (this.state.ruminating && !isComatoseOrAsleep) {
            this.ruminateCycle += dt;
            this.bolusChewTime += dt;
            const rate = (this.state.ruminateRate / 60) * Math.PI * 2;
            const rateHz = (this.state.ruminateRate || 60) / 60;
            const chews = Math.floor(this.bolusChewTime * rateHz);
            this.telemetry.bolusChews = Math.min(75, chews);
            this.telemetry.chewingRateBpm = this.state.ruminateRate;

            if (this.ruminatePaused) {
                this.ruminatePauseTimer -= dt;
                const swallow = Math.sin((3.5 - this.ruminatePauseTimer) * 4.0);
                this._applyAnatomicalRot('neck1', swallow * 0.05, 0, 0);
                this._applyAnatomicalRot('neck2', swallow * 0.04, 0, 0);
                if (this.ruminatePauseTimer <= 0) {
                    this.ruminatePaused = false;
                    this.ruminateCycle = 0;
                    this.bolusChewTime = 0;
                }
            } else {
                const angle = this.ruminateCycle * rate;
                // Biologische herkauwbeweging (Bos taurus):
                // Gesloten bek: GEEN grote verticale bek-opening (lippen blijven gesloten).
                // Ritmische laterale maalgang (zijwaartse uitslag van de onderkaak tegen de maalkiezen).
                // Tong blijft ALTIJD 100% binnen in de bek (nooit tong naar buiten tijdens herkauwen).
                const lateralGrind = Math.sin(angle) * 0.035;
                const rollGrind    = Math.cos(angle) * 0.012;
                const verticalMicro= Math.max(0, Math.cos(angle)) * 0.005; // minimale speling tussen kauwslagen
                this._applyAnatomicalRot('jaw', verticalMicro, lateralGrind, rollGrind);

                if (this.bones.tongue1) { this._markBoneProcedural(this.bones.tongue1); this.bones.tongue1.rotation.set(0, 0, 0); }
                if (this.bones.tongue2) { this._markBoneProcedural(this.bones.tongue2); this.bones.tongue2.rotation.set(0, 0, 0); }
                if (this.bones.tongue3) { this._markBoneProcedural(this.bones.tongue3); this.bones.tongue3.rotation.set(0, 0, 0); }

                // Jan Hulsen norm: 55-65 slagen per brok
                if (chews >= 58 || this.bolusChewTime > 48.0) {
                    this.ruminatePaused = true;
                    this.ruminatePauseTimer = 4.0;
                }
            }
        } else {
            this.telemetry.chewingRateBpm = 0;
            this.telemetry.bolusChews = 0;
        }

        // ── B. Hittestress & Panting Score (0-4) ──────────────────────────────
        if (this.state.heatStress) {
            const pant = Math.max(1, this.state.pantingScore || 3);
            this.telemetry.currentPantingScore = pant;
            // Laat this.state.breathingRate ongemoeid zodat de basissnelheid na uitschakelen behouden blijft

            this._applyAnatomicalRot('neck1', 0.15 + pant * 0.04, 0, 0);
            this._applyAnatomicalRot('head', -0.08 - pant * 0.03, 0, 0);
            this._applyAnatomicalRot('earL', -0.10, -0.15, 0);
            this._applyAnatomicalRot('earR', -0.10, -0.15, 0);

            if (pant >= 2) this._applyAnatomicalRot('jaw', 0.18 + pant * 0.05, 0, 0);
            if (pant >= 3) {
                // Tong krult omlaag over de onderlip uit de open bek (+rz)
                if (this.bones.tongue1) this._applyAnatomicalRot('tongue1', 0.14, 0, 0);
                if (this.bones.tongue2) this._applyAnatomicalRot('tongue2', 0.18, 0, 0);
                if (this.bones.tongue3) this._applyAnatomicalRot('tongue3', 0.12, 0, 0);
            }
        } else {
            this.telemetry.currentPantingScore = 0;
        }

        // ── C. Flanklikken (Self-Grooming) ───────────────────────────────────
        if (this.state.flankLicking) {
            // Diepe C-boog van wervelkolom, hals en kop naar de linkerflank (-ry = links)
            this._applyAnatomicalRot('spine1', 0, -0.10, 0);
            this._applyAnatomicalRot('spine2', 0, -0.18, 0);
            this._applyAnatomicalRot('spine3', 0, -0.16, 0);
            this._applyAnatomicalRot('chest',  0, -0.22, 0);
            this._applyAnatomicalRot('neck1',  0.12, -0.45, 0);
            this._applyAnatomicalRot('neck2',  0.10, -0.40, 0);
            this._applyAnatomicalRot('neck3',  0.08, -0.35, 0);
            this._applyAnatomicalRot('neck4',  0.06, -0.28, 0);
            this._applyAnatomicalRot('head',   0.08, -0.32, 0);
            this._applyAnatomicalRot('jaw',    0.14 + Math.sin(t * 5.0) * 0.06, 0, 0);
            if (this.bones.tongue1) this._applyAnatomicalRot('tongue1', 0.14 + Math.sin(t * 5.0) * 0.08, 0, 0);
        }

        // ── D. Pootstampen tegen vliegen ────────────────────────────────────
        if (this.state.footStamping) {
            const stampCycle = Math.sin(t * 8.0);
            if (stampCycle > 0) {
                // Schouder & elleboog iets voorwaarts/omhoog, voorknie (carpus = pasternFR) krachtig naar achteren buigen
                this._applyAnatomicalRot('upperLegFR',  stampCycle * 0.30, 0, 0);
                this._applyAnatomicalRot('lowerLegFR',  stampCycle * 0.40, 0, 0);
                this._applyAnatomicalRot('pasternFR',  -stampCycle * 1.15, 0, 0);
                this._applyAnatomicalRot('hoofFR',     -stampCycle * 0.25, 0, 0);
            }
        }

        // ── E. Dreighouding (Head-Butting Threat) ────────────────────────────
        const tb = this._threatBlend;
        if (tb > 0.001) {
            this._applyAnatomicalRot('neck1', 0.48 * tb, 0, 0); // Kop laag bij de grond
            this._applyAnatomicalRot('head',  0.30 * tb, 0, 0); // Hoorns/voorhoofd frontaal
            this._applyAnatomicalRot('earL', -0.45 * tb, -0.15 * tb, 0); // Beide oren naar achter gedraaid
            this._applyAnatomicalRot('earR', -0.45 * tb, -0.15 * tb, 0);
        }

        // ── F. Bespringen / Rijden (Mounting Behavior) ───────────────────────
        const mb = this._mountBlend;

        if (mb > 0.001) {
            // Slerp romp en alle 4 ledematen naar baseQuat om stapzwaai/rompdraaiing uit walk/idle
            // zuiver te neutraliseren naar een stabiele, symmetrische steun- en klemhouding
            ['pelvis', 'spine1', 'spine2', 'spine3', 'chest',
             'collarFL', 'collarFR', 'upperLegFL', 'upperLegFR', 'lowerLegFL', 'lowerLegFR', 'pasternFL', 'pasternFR', 'hoofFL', 'hoofFR',
             'upperLegHL', 'upperLegHR', 'lowerLegHL', 'lowerLegHR', 'pasternHL', 'pasternHR', 'hoofHL', 'hoofHR'].forEach(k => {
                const bone = this.bones[k];
                if (bone && bone._baseQuat) {
                    this._markBoneProcedural(bone);
                    bone.quaternion.slerp(bone._baseQuat, mb);
                }
            });

            // 1. Bekken en Wervelkolom: Oprichting van de voorhand (Rearing / Upward pitch = -rz)
            this._applyAnatomicalRot('pelvis', -0.50 * mb, 0, 0);
            this._applyAnatomicalRot('spine1', -0.10 * mb, 0, 0);
            this._applyAnatomicalRot('spine2', -0.06 * mb, 0, 0);
            this._applyAnatomicalRot('spine3', -0.03 * mb, 0, 0);

            // 2. Achterpoten: Grondcontact en dragende steunfunctie (compenseren pelvis -0.50)
            this._applyAnatomicalRot('upperLegHL', -0.42 * mb,  0.05 * mb, 0);
            this._applyAnatomicalRot('upperLegHR', -0.42 * mb, -0.05 * mb, 0);
            this._applyAnatomicalRot('lowerLegHL',  0.10 * mb, 0, 0);
            this._applyAnatomicalRot('lowerLegHR',  0.10 * mb, 0, 0);
            this._applyAnatomicalRot('pasternHL',  -0.08 * mb, 0, 0);
            this._applyAnatomicalRot('pasternHR',  -0.08 * mb, 0, 0);

            // 3. Voorpoten: Klemhouding / Omhelzing (Clasping posture om partnerflank)
            this._applyAnatomicalRot('collarFL',    0.22 * mb,  0.08 * mb, 0);
            this._applyAnatomicalRot('collarFR',    0.22 * mb, -0.08 * mb, 0);
            this._applyAnatomicalRot('upperLegFL',  0.25 * mb,  0.05 * mb, 0);
            this._applyAnatomicalRot('upperLegFR',  0.25 * mb, -0.05 * mb, 0);
            this._applyAnatomicalRot('lowerLegFL', -0.55 * mb, 0, 0);
            this._applyAnatomicalRot('lowerLegFR', -0.55 * mb, 0, 0);
            this._applyAnatomicalRot('pasternFL',  -0.25 * mb, 0, 0);
            this._applyAnatomicalRot('pasternFR',  -0.25 * mb, 0, 0);

            // 4. Hals en Kop: Voorwaarts gericht over de schoft van de partner
            this._applyAnatomicalRot('neck1', 0.26 * mb, 0, 0);
            this._applyAnatomicalRot('head',  0.18 * mb, 0, 0);

            // 5. Staart: Opgewonden staartheffing (+rz)
            this._applyAnatomicalRot('tail0', 0.38 * mb, 0, 0);
            this._applyAnatomicalRot('tail1', 0.22 * mb, 0, 0);

            // 6. Ritmische dek-stoot / copulatoire puls (~1.3 Hz)
            if (mb > 0.4) {
                const thrust = Math.sin(t * 8.0) * 0.04 * mb;
                this._applyAnatomicalRot('pelvis', thrust, 0, 0);
            }
        }

        // ── G. Flehmen Reukrespons ──────────────────────────────────────────
        const fb = this._flehmenBlend;
        if (fb > 0.001) {
            this._applyAnatomicalRot('neck1', -0.28 * fb, 0, 0);
            this._applyAnatomicalRot('head',  -0.35 * fb, 0, 0);
            this._applyAnatomicalRot('jaw',    0.22 * fb, 0, 0); // Bovenlip opgetrokken
        }

        // ── Sociale Kudde-Interacties (research Broom & Fraser 2015 / Bouissou 2001) ──
        if (this.state.allogroomingActive) {
            // Likker: hals schuin naar links (-ry) richting partner, mond open, ritmische tonglikbewegingen
            this._applyAnatomicalRot('neck1', 0.14, -0.38, 0);
            this._applyAnatomicalRot('head',  0.12, -0.32, 0);
            this._applyAnatomicalRot('jaw',   0.20, 0, 0);
            const lick = Math.sin(t * 7.5);
            if (lick > 0) {
                this._applyAnatomicalRot('tongue1', 0.14 * lick, 0, 0);
                this._applyAnatomicalRot('tongue2', 0.20 * lick, 0, 0);
                this._applyAnatomicalRot('tongue3', 0.14 * lick, 0, 0);
            }
        }
        if (this.state.allogroomingReceiver) {
            // Ontvanger: hals horizontaal gestrekt, oren ontspannen (hartslagverlagend kalmeringsgedrag)
            this._applyAnatomicalRot('neck1', -0.16, -0.12, 0);
            this._applyAnatomicalRot('head',  -0.12, -0.08, 0);
            this._applyAnatomicalRot('earL',  -0.15, -0.35, 0);
            this._applyAnatomicalRot('earR',  -0.15, -0.35, 0);
        }
        if (this.state.headAversion) {
            // Onderdanige koe wendt kop 30° zijwaarts af van dominante koe (Bouissou et al. 2001)
            this._applyAnatomicalRot('neck1',  0.12, -0.52, 0);
            this._applyAnatomicalRot('head',  -0.05, -0.38, 0);
            this._applyAnatomicalRot('earL',  -0.35, -0.20, 0);
            this._applyAnatomicalRot('earR',  -0.35, -0.20, 0);
        }
        if (this.state.socialSniffing) {
            // Neus-aan-neus begroeting & feromoneninspectie: snuit naar voren gestrekt (+Z)
            this._applyAnatomicalRot('neck1',  0.08, 0, 0);
            this._applyAnatomicalRot('neck2',  0.04, 0, 0);
            this._applyAnatomicalRot('head',  -0.14, 0, 0);
        }

        // ── H. Tochtigheid (Sta-Tocht & Lordose) ───────────────────────────────
        if (this._estrusBlend === undefined) this._estrusBlend = 0.0;
        const targetEstrus = this.state.estrus ? 1.0 : 0.0;
        this._estrusBlend = THREE.MathUtils.damp(this._estrusBlend, targetEstrus, 4.0, dt);
        const eb = this._estrusBlend;
        if (eb > 0.001) {
            // Lordose: lendenrug hol getrokken om dekking toe te staan (met bekken- & borstcompensatie)
            this._applyAnatomicalRot('pelvis',  0.05 * eb, 0, 0);
            this._applyAnatomicalRot('spine1', -0.07 * eb, 0, 0);
            this._applyAnatomicalRot('spine2', -0.04 * eb, 0, 0);
            this._applyAnatomicalRot('chest',   0.06 * eb, 0, 0);
            // Staartbasis opgetild (+rz) en lateraal afgewend (+ry) (vulva-presentatie)
            this._applyAnatomicalRot('tail0',   0.24 * eb, 0.16 * eb, 0);
            this._applyAnatomicalRot('tail1',   0.12 * eb, 0.10 * eb, 0);

            // Sta-tocht reflex (bij stilstaan): achterpoten breed (±ry abductie) en alert
            if (this.state.gait === 'idle' || this.state.gait === 'idleRest') {
                this._applyAnatomicalRot('upperLegHL', 0,  0.06 * eb, 0);
                this._applyAnatomicalRot('upperLegHR', 0, -0.06 * eb, 0);
                this._applyAnatomicalRot('head', -0.08 * eb, 0, 0);
            }
        }

        // ── I. Pijngezicht & Buikpijn / Zaagbokshouding ──────────────────────
        if (this.state.bovinePainFace) {
            // Oren achterwaarts & omlaag gericht ("lamb ears", Gleerup 2015), ogen geknepen (+rz)
            this._applyAnatomicalRot('earL', -0.55, -0.35, 0);
            this._applyAnatomicalRot('earR', -0.55, -0.35, 0);
            this._applyAnatomicalRot('eyelidL', 0.45, 0, 0);
            this._applyAnatomicalRot('eyelidR', 0.45, 0, 0);
        }
        if (this.state.sawhorseStance) {
            // Zaagbokshouding: voorpoten naar voren (+rz), achterpoten naar achteren (-rz), lendenkyfose
            this._applyAnatomicalRot('upperLegFL',  0.20, 0, 0);
            this._applyAnatomicalRot('upperLegFR',  0.20, 0, 0);
            this._applyAnatomicalRot('upperLegHL', -0.22, 0, 0);
            this._applyAnatomicalRot('upperLegHR', -0.22, 0, 0);
            this._applyAnatomicalRot('pelvis',     -0.08, 0, 0);
            this._applyAnatomicalRot('spine1',      0.04, 0, 0);
            this._applyAnatomicalRot('spine2',      0.08, 0, 0);
            this._applyAnatomicalRot('spine3',      0.04, 0, 0);
            this._applyAnatomicalRot('chest',      -0.08, 0, 0);
        }
        if (this.state.lethargic) {
            // Ziek / lusteloos: hangende kop (+rz) en hangende oren (-upDown)
            this._applyAnatomicalRot('neck1', 0.42, 0, 0);
            this._applyAnatomicalRot('head',  0.15, 0, 0);
            this._applyAnatomicalRot('earL', -0.15, -0.55, 0);
            this._applyAnatomicalRot('earR', -0.15, -0.55, 0);
        }

        // ── J. Loeien ───────────────────────────────────────────────────────
        const bb = this._bellowBlend;
        if (bb > 0.001) {
            const yellPulse = Math.sin(t * 8.0);
            this._applyAnatomicalRot('neck1', -0.32 * bb, 0, 0);
            this._applyAnatomicalRot('head',  -0.25 * bb, 0, 0);
            this._applyAnatomicalRot('jaw',   (0.40 + yellPulse * 0.08) * bb, 0, 0);
            this._applyAnatomicalRot('tail0',  0.22 * bb, 0, 0);
        }

        // ── K. Mesten & Plassen ─────────────────────────────────────────────
        if (this.state.defecation) {
            this._applyAnatomicalRot('pelvis', -0.10, 0, 0);
            this._applyAnatomicalRot('spine1',  0.06, 0, 0);
            this._applyAnatomicalRot('spine2',  0.08, 0, 0);
            this._applyAnatomicalRot('chest',  -0.04, 0, 0);
            this._applyAnatomicalRot('tail0',   0.80, 0, 0);
            this._applyAnatomicalRot('tail1',   0.55, 0, 0);
        }
        if (this.state.urination) {
            this._applyAnatomicalRot('pelvis', -0.12, 0, 0);
            this._applyAnatomicalRot('spine1',  0.06, 0, 0);
            this._applyAnatomicalRot('spine2',  0.09, 0, 0);
            this._applyAnatomicalRot('chest',  -0.03, 0, 0);
            this._applyAnatomicalRot('tail0',   0.65, 0, 0);
            // Achterpoten gespreid op ±ry (abductie) en iets naar achteren (-rz)
            this._applyAnatomicalRot('upperLegHL', -0.08,  0.18, 0);
            this._applyAnatomicalRot('upperLegHR', -0.08, -0.18, 0);
        }

        // ── L. Kopschudden ──────────────────────────────────────────────────
        if (this.state.headShake) {
            const shake = Math.sin(t * 26) * 0.22;
            const earFlap = Math.cos(t * 52) * 0.24;
            this._applyAnatomicalRot('head', 0, shake, 0);
            this._applyAnatomicalRot('earL', -shake * 1.5, earFlap, 0);
            this._applyAnatomicalRot('earR',  shake * 1.5, earFlap, 0);
        }

        // ── M. Oren Flikkeren ───────────────────────────────────────────────
        if (this.state.earFlickL && !this.state.headShake) {
            const fL = this.springs.earL.currentValue;
            this._applyAnatomicalRot('earL', fL * 0.55, fL * 0.45, 0);
        }
        if (this.state.earFlickR && !this.state.headShake) {
            const fR = this.springs.earR.currentValue;
            this._applyAnatomicalRot('earR', fR * 0.55, fR * 0.45, 0);
        }

        // Spontane timers (deterministische dt-aftellers i.p.v. setTimeout)
        if (this._autoEarLFlickTimer > 0) {
            this._autoEarLFlickTimer -= dt;
            if (this._autoEarLFlickTimer <= 0) {
                this._autoEarLFlickTimer = 0;
                this.state.earFlickL = false;
            }
        }
        if (this._autoEarRFlickTimer > 0) {
            this._autoEarRFlickTimer -= dt;
            if (this._autoEarRFlickTimer <= 0) {
                this._autoEarRFlickTimer = 0;
                this.state.earFlickR = false;
            }
        }
        if (this._autoStampTimer > 0) {
            this._autoStampTimer -= dt;
            if (this._autoStampTimer <= 0) {
                this._autoStampTimer = 0;
                this.state.footStamping = false;
            }
        }

        this._auto.earL -= dt;
        if (this._auto.earL <= 0) {
            this.state.earFlickL = true;
            this._autoEarLFlickTimer = 0.32;
            this._auto.earL = 3.5 + Math.random() * 6.5;
        }
        this._auto.earR -= dt;
        if (this._auto.earR <= 0) {
            this.state.earFlickR = true;
            this._autoEarRFlickTimer = 0.32;
            this._auto.earR = 4.5 + Math.random() * 7.5;
        }
        this._auto.stamp -= dt;
        if (this._auto.stamp <= 0) {
            this.state.footStamping = true;
            this._autoStampTimer = 0.80;
            this._auto.stamp = 12.0 + Math.random() * 20.0;
        }
    }

    _applyZootechnicalConformation(dt) {
        const bcs = this.state.bcs !== undefined ? this.state.bcs : 3.0;
        const parity = this.state.parity !== undefined ? this.state.parity : 2;
        const gestDays = this.state.gestationDays !== undefined ? this.state.gestationDays : 0;
        const rumenFill = (this.state.rumenScore !== undefined)
            ? Math.max(0.0, Math.min(1.0, (this.state.rumenScore - 1.0) / 4.0))
            : (this.state.rumenFill !== undefined ? this.state.rumenFill : 0.65);
        const gestProg = Math.max(0, Math.min(1.0, gestDays / 280.0));
        const fetalVolume = Math.pow(gestProg, 2.8); // Exponentiële foetale groei in trimester 3

        // ── 1. Authentieke Geometrische Conformatie (BCS, Dracht, Pens, Pariteit) ──
        // Alle volumetrische en fysiologische conformatie (BCS, kalfbuik, pens en frame)
        // wordt direct op de hoekpunten (vertices) gemodelleerd. Zo vermijden we categorisch
        // exponentiële schaalvermenigvuldiging (compounding in Spine1 -> Spine2 -> Spine3 -> Chest).
        this._applyAnatomicalConformation(bcs, gestDays, parity, rumenFill);

        // ── 1b. CRV Lineair Exterieur Effecten (Schaal 88 - 112) ──
        let baseChestW = 1.0;
        let baseChestD = 1.0;
        let bt = null;
        if (this.breedingManager) {
            bt = this.breedingManager.getTraits();
            // Hoogtemaat (Stature: 88 compact .. 112 groot frame)
            if (bt.stature && this.model) {
                const statScale = 1.0 + (bt.stature - 100) * 0.015;
                this.model.scale.set(statScale, statScale, statScale);
            }
            // Voorhand & Borstbreedte (88 smal .. 112 breed)
            if (bt.chestWidth) {
                baseChestW = 1.0 + (bt.chestWidth - 100) * 0.012;
                const chestDelta = (bt.chestWidth - 100) * 0.0075;
                if (this.bones.collarFL && this.bones.collarFL._basePos) {
                    this.bones.collarFL.position.x = this.bones.collarFL._basePos.x + chestDelta;
                }
                if (this.bones.collarFR && this.bones.collarFR._basePos) {
                    this.bones.collarFR.position.x = this.bones.collarFR._basePos.x - chestDelta;
                }
            }
            // Inhoud & Rompdiepte (88 ondiep .. 112 diep)
            if (bt.bodyDepth) {
                baseChestD = 1.0 + (bt.bodyDepth - 100) * 0.012;
            }
            // Kruisligging (88 overbouwd/oplopend .. 100 ideaal .. 112 steil/dakvormig)
            if (bt.rumpAngle) {
                const rumpTilt = (bt.rumpAngle - 100) * 0.014;
                this._applyAnatomicalRot('pelvis', -rumpTilt, 0, 0);
            }
            // Kruisbreedte (88 smal .. 112 breed tussen zitbeenderen)
            if (bt.rumpWidth) {
                const rumpDelta = (bt.rumpWidth - 100) * 0.0075;
                if (this.bones.upperLegHL && this.bones.upperLegHL._basePos) {
                    this.bones.upperLegHL.position.x = this.bones.upperLegHL._basePos.x + rumpDelta;
                }
                if (this.bones.upperLegHR && this.bones.upperLegHR._basePos) {
                    this.bones.upperLegHR.position.x = this.bones.upperLegHR._basePos.x - rumpDelta;
                }
            }
            // Stand achterbenen & pootvrijwaring alleen toepassen in staande/lopende houding.
            // In liggende toestand (borstligging, downer, zijligging) zijn poten reeds anatomisch opgevouwen.
            const isRecumbent = (this.state.gait === 'lyingSternal' || this.state.gait === 'lying' ||
                                 this.state.gait === 'lyingSleepFlank' || this.state.gait === 'downerCow' ||
                                 this.state.gait === 'downer' || this.state.gait === 'fallen' ||
                                 this.state.gait === 'lyingLateral' || this.state.gait === 'lyingSleep' ||
                                 this.state.gait === 'lieDown');

            if (!isRecumbent) {
                // Stand achterbenen achter (88 koehakkig/hakken naar binnen .. 100 parallel .. 112 wijd)
                if (bt.rearLegRear) {
                    const hockDev = (bt.rearLegRear - 100) * 0.008;
                    if (hockDev < 0) {
                        // Koehakkig: hakken naar binnen, onderbenen iets naar buiten
                        this._applyAnatomicalRot('upperLegHL', 0,  hockDev, 0);
                        this._applyAnatomicalRot('upperLegHR', 0, -hockDev, 0);
                        this._applyAnatomicalRot('lowerLegHL', 0, -hockDev * 1.1, 0);
                        this._applyAnatomicalRot('lowerLegHR', 0,  hockDev * 1.1, 0);
                    } else {
                        // Wijd/parallel: poten wijder zonder scharen
                        this._applyAnatomicalRot('upperLegHL', 0,  hockDev * 0.7, 0);
                        this._applyAnatomicalRot('upperLegHR', 0, -hockDev * 0.7, 0);
                        this._applyAnatomicalRot('lowerLegHL', 0,  hockDev * 0.4, 0);
                        this._applyAnatomicalRot('lowerLegHR', 0, -hockDev * 0.4, 0);
                    }
                }
                // Stand achterbenen zij (88 steil .. 100 normaal .. 112 sabelbenig/krom)
                if (bt.rearLegSide) {
                    const hockTilt = (bt.rearLegSide - 100) * 0.025;
                    this._applyAnatomicalRot('lowerLegHL', hockTilt, 0, 0);
                    this._applyAnatomicalRot('lowerLegHR', hockTilt, 0, 0);
                    // Kinematische ketencompensatie (WHFF & Sprecher validatie):
                    // koot en bovenbeen compenseren zodat zool horizontaal en op de grond blijft (P_hoof,y == 0)
                    this._applyAnatomicalRot('pasternHL',  -hockTilt * 0.65, 0, 0);
                    this._applyAnatomicalRot('pasternHR',  -hockTilt * 0.65, 0, 0);
                    this._applyAnatomicalRot('upperLegHL', -hockTilt * 0.35, 0, 0);
                    this._applyAnatomicalRot('upperLegHR', -hockTilt * 0.35, 0, 0);
                }
                // Klauwhoek (88 plat/lage verzenen .. 100 normaal .. 112 steil)
                if (bt.clawAngle) {
                    const clawTilt = (bt.clawAngle - 100) * 0.025;
                    this._applyAnatomicalRot('pasternHL', clawTilt, 0, 0);
                    this._applyAnatomicalRot('pasternHR', clawTilt, 0, 0);
                    this._applyAnatomicalRot('pasternFL', clawTilt, 0, 0);
                    this._applyAnatomicalRot('pasternFR', clawTilt, 0, 0);
                }
                // Voorbeenstand (88 frans/naar buiten .. 100 recht .. 112 recht/parallel)
                if (bt.frontLegStance) {
                    const frontLegYaw = (bt.frontLegStance - 100) * 0.015;
                    this._applyAnatomicalRot('hoofFL', 0, -frontLegYaw, 0);
                    this._applyAnatomicalRot('hoofFR', 0,  frontLegYaw, 0);
                }
            }
        }

        // ── 1c. Vetzucht, Inhoud & Dracht: Laterale Pootvrijwaring (Anti-Clipping) ──
        // Alleen actief in stand/gangwerk; bij ligging zijn benen rustig gevouwen
        const isRecumbentForClearance = (this.state.gait === 'lyingSternal' || this.state.gait === 'lying' ||
                                        this.state.gait === 'lyingSleepFlank' || this.state.gait === 'downerCow' ||
                                        this.state.gait === 'downer' || this.state.gait === 'fallen' ||
                                        this.state.gait === 'lyingLateral' || this.state.gait === 'lyingSleep' ||
                                        this.state.gait === 'lieDown');

        if (!isRecumbentForClearance) {
            const fatBCS = Math.max(0, (bcs - 3.0) / 2.0); // 0 .. 1
            const modCW = bt ? Math.max(0, ((bt.chestWidth || 100) - 100) / 12.0) : 0;
            const modBD = bt ? Math.max(0, ((bt.bodyDepth || 100) - 100) / 12.0) : 0;
            const modRW = bt ? Math.max(0, ((bt.rumpWidth || 100) - 100) / 12.0) : 0;

            const frontClearance = fatBCS * 0.12 + modCW * 0.08 + modBD * 0.04 + fetalVolume * 0.04;
            if (frontClearance > 0.001) {
                this._applyAnatomicalRot('upperLegFL', 0,  frontClearance, 0);
                this._applyAnatomicalRot('upperLegFR', 0, -frontClearance, 0);
            }

            const hindClearance = 0.012 + fatBCS * 0.08 + modRW * 0.06 + fetalVolume * 0.08;
            if (hindClearance > 0.001) {
                this._applyAnatomicalRot('upperLegHL', 0,  hindClearance, 0);
                this._applyAnatomicalRot('upperLegHR', 0, -hindClearance, 0);
                this._applyAnatomicalRot('lowerLegHL', 0, -hindClearance * 0.60, 0);
                this._applyAnatomicalRot('lowerLegHR', 0,  hindClearance * 0.60, 0);
                this._applyAnatomicalRot('pasternHL',  0, -hindClearance * 0.40, 0);
                this._applyAnatomicalRot('pasternHR',  0,  hindClearance * 0.40, 0);
            }
        }

        // Vergrendel alle wervelkolom- en bekkenbotten permanent op 1.0 (schaalvermenigvuldiging uitgesloten)
        if (this.bones.spine1) this.bones.spine1.scale.set(1.0, 1.0, 1.0);
        if (this.bones.spine2) this.bones.spine2.scale.set(1.0, 1.0, 1.0);
        if (this.bones.spine3) this.bones.spine3.scale.set(1.0, 1.0, 1.0);
        if (this.bones.pelvis) this.bones.pelvis.scale.set(1.0, 1.0, 1.0);
        this._baseChestWidth = baseChestW;
        this._baseChestDepth = baseChestD;

        // Verslapping bekkenbanden in laatste 14 dagen van dracht (relaxine & oestrogeen)
        // Klinisch afkalfkenmerk: wegzakken van de sacrosciatische banden naast de staartinplant
        if (gestDays >= 266 && this.bones.pelvis) {
            const relaxin = (gestDays - 266) / 16.0;
            this._applyAnatomicalRot('pelvis', relaxin * 0.05, 0, 0);
            if (this.bones.tail0) {
                this._applyAnatomicalRot('tail0', -relaxin * 0.08, 0, 0);
            }
        }

        // ── 3. Pariteit, Dracht & Uierconformatie (Colostrogenese / Opstuwing) ─
        // Pariteit 0: compact hoog vaarzenuier
        // Pariteit 4-5+: diep hangend meerkalfsuier door uitgerekte ophangband
        // Laatdrachtig (dag 240-280): uierstuwing (oedeem en colostrumvorming vóór het kalven)
        if (this.bones.udder1) {
            let udderScaleY = 1.0;
            let udderScaleXZ = 1.0;
            let udderOffsetY = 0;
            if (parity === 0) {
                udderScaleY = 0.65;
                udderScaleXZ = 0.82;
                udderOffsetY = 0.045;
            } else if (parity === 1) {
                udderScaleY = 0.88;
                udderScaleXZ = 0.95;
                udderOffsetY = 0.015;
            } else if (parity >= 4) {
                udderScaleY = 1.35;
                udderScaleXZ = 1.15;
                udderOffsetY = -0.065;
            }

            // CRV Uierdiepte fokwaarde invloed (88 diep .. 112 ondiep)
            if (bt && bt.udderDepth) {
                const udderDepthMod = (bt.udderDepth - 100) * 0.012;
                udderOffsetY += udderDepthMod;
                udderScaleY -= udderDepthMod * 1.5;
            }

            // CRV Speenlengte fokwaarde invloed (88 kort .. 112 lang)
            if (bt && bt.teatLength && this.bones.udder2) {
                const teatScale = 1.0 + (bt.teatLength - 100) * 0.025;
                this.bones.udder2.scale.set(teatScale, teatScale, teatScale);
            }

            // Pre-partum uierstuwing en oedeem in de laatste 40 dagen
            const preCalvingUdderBoost = (gestDays >= 240) ? ((gestDays - 240) / 40.0) * 0.50 : 0;
            const effectiveUdderFill = Math.min(1.0, this.state.udderFill + preCalvingUdderBoost);

            // In RigUdder1 is local X = verticaal (diepte/hoogte), local Y = voor/achter, local Z = breedte
            this.bones.udder1.scale.set(
                Math.max(0.35, udderScaleY * (0.75 + effectiveUdderFill * 0.65)),
                udderScaleXZ * (1.0 + effectiveUdderFill * 0.40),
                udderScaleXZ * (1.0 + effectiveUdderFill * 0.35)
            );
            // In RigPelvis lokale ruimte is +X omhoog (1 unit = 1 cm)
            if (this.bones.udder1._basePos) {
                this.bones.udder1.position.x = this.bones.udder1._basePos.x + (udderOffsetY - preCalvingUdderBoost * 0.035) * 100;
                this.bones.udder1.position.y = this.bones.udder1._basePos.y;
            }
        }

        // ── 4. Waggelpas bij hoogdrachtige koeien ─────────────────────────────
        // Door de zware buik en het volle uier worden de achterpoten breder neergezet (abductie)
        if (gestDays >= 180 && (this.state.gait === 'walk' || this.state.gait === 'trot')) {
            const waddle = Math.sin(this.walkCyclePhase * Math.PI * 2) * (fetalVolume * 0.05);
            this._applyAnatomicalRot('upperLegHL', 0,  fetalVolume * 0.045, 0);
            this._applyAnatomicalRot('upperLegHR', 0, -fetalVolume * 0.045, 0);
            this._applyAnatomicalRot('pelvis', 0, 0, waddle * 0.4);
        }
    }

    _applyBreathing(dt) {
        const pant   = this.state.heatStress ? Math.max(1, this.state.pantingScore || 3) : 0;
        const bpm    = this.state.heatStress ? Math.max(this.state.breathingRate, 50 + pant * 15) : this.state.breathingRate;
        const freq   = (bpm / 60) * Math.PI * 2;
        const breath = Math.sin(this.time * freq) * 0.5 + 0.5;
        const amp    = this.state.heatStress ? 0.08 : 0.028;
        const baseWidth = this._baseChestWidth || 1.0;
        const baseDepth = this._baseChestDepth || 1.0;
        if (this.bones.chest) {
            // Ademhaling zet de borstkas LATERAAL (ribbenuitzetting, Local Z) en VENTRAAL (Local Y) uit.
            // Local X (lengte) blijft altijd 1.0!
            const sY = baseDepth * (1 + breath * amp * 0.55);
            const sZ = baseWidth * (1 + breath * amp);
            this.bones.chest.scale.set(1.0, sY, sZ);

            // ── Zwaartekracht & Synsarcosis-verankering (Dyce et al. 2010 / Phillips 2002) ──
            // Bij herkauwers rust het gewicht van de thorax via de spiersling (m. serratus ventralis)
            // stabiel op de voorbenen. De klauwen blijven onder zwaartekracht en grondreactiekracht
            // 100% vlak op de grond staan en mogen NOOIT op-en-neer wippen door ademhaling.
            const invY = 1.0 / sY;
            const invZ = 1.0 / sZ;
            ['collarFL', 'collarFR', 'shoulderFL', 'shoulderFR'].forEach(k => {
                const c = this.bones[k];
                if (c && c._basePos) {
                    c.scale.set(1.0, invY, invZ);
                    c.position.set(c._basePos.x, c._basePos.y * invY, c._basePos.z * invZ);
                }
            });
            if (this.bones.neck1 && this.bones.neck1._basePos) {
                const n = this.bones.neck1;
                n.scale.set(1.0, invY, invZ);
                n.position.set(n._basePos.x, n._basePos.y * invY, n._basePos.z * invZ);
            }
        }
    }

    _applyBlinking(dt) {
        if (this._blinkDurationTimer > 0) {
            this._blinkDurationTimer -= dt;
            if (this._blinkDurationTimer <= 0) {
                this._blinkDurationTimer = 0;
                this.isBlinking = false;
            }
        }

        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) {
            this.isBlinking = true;
            this._blinkDurationTimer = 0.16;
            this.blinkTimer = 2.5 + Math.random() * 4.0;
        }

        if (this.isBlinking && !this.state.bovinePainFace &&
            this.state.gait !== 'lyingSleepFlank' && this.state.gait !== 'lyingLateral' &&
            this.state.gait !== 'lyingSleep' && this.state.gait !== 'downerCow' &&
            this.state.gait !== 'downer' && this.state.gait !== 'fallen') {
            this._applyAnatomicalRot('eyelidL', 0.65, 0, 0);
            this._applyAnatomicalRot('eyelidR', 0.65, 0, 0);
        }
    }

    _applyPhysics(dt) {
        if (this.bones.udder1) {
            if (this.state.gait === 'walk' || this.state.gait === 'trot') {
                const impulseX = Math.sin(this.walkCyclePhase * Math.PI * 4) * this.state.walkSpeed * 0.95;
                const impulseZ = Math.cos(this.walkCyclePhase * Math.PI * 2) * this.state.walkSpeed * 0.45;
                this.springs.udderX.velocity += impulseX;
                this.springs.udderZ.velocity += impulseZ;
            }
            const ux = this.springs.udderX.update(dt);
            const uz = this.springs.udderZ.update(dt);
            this._applyAnatomicalRot('udder1', uz * 0.07, ux * 0.07, 0);
        }

        const intensity = (this.state.tailSwishIntensity !== undefined ? this.state.tailSwishIntensity : (this.state.tailSwish ?? 0.25));
        const swish = Math.sin(this.time * 4) * (Number.isFinite(intensity) ? intensity : 0.25) * 0.90;
        this.springs.tailX.setTarget(swish);
        const tx = this.springs.tailX.update(dt) || 0;
        const tz = this.springs.tailZ.update(dt) || 0;
        ['tail0','tail1','tail2','tail3','tail4','tail5'].forEach((k, i) => {
            const dec = 1.0 + i * 0.35;
            this._applyAnatomicalRot(k, tz * 0.10 * dec, tx * 0.16 * dec, 0);
        });

        this.springs.earL.setTarget(this.state.earFlickL ? Math.sin(this.time * 15) * 0.65 : 0);
        this.springs.earR.setTarget(this.state.earFlickR ? Math.sin(this.time * 15 + 1) * 0.65 : 0);
        this.springs.earL.update(dt);
        this.springs.earR.update(dt);
    }

    /**
     * Routeert anatomische rotaties (pitch, yaw, roll) naar de werkelijke lokale GLB-assen per botcategorie:
     * - spine/chest/neck/head/jaw/tongue: pitch=rz (+omlaag / kaak open), yaw=ry (+rechts/-links), roll=rx (+rechtskantelen)
     * - pelvis:                           pitch=rz (+voor omlaag/-voor omhoog), yaw=rx, roll=ry (+linkerheup omhoog)
     * - tail0..5:                         pitch=rz (+omhoog), yaw=ry (+rechts/-links), roll=rx
     * - legs (upper/lower/pastern/hoof):  pitch=rz (swing +voor/-achter), yaw=ry (abductie +links/-rechts), roll=rx (axiaal)
     * - collarFL/FR:                      pitch=rx (-rx op L, +rx op R; swing +voor), yaw=rz (-rz op L, +rz op R; lateraal +links/-rechts), roll=ry (+ry op L, -ry op R; axiaal)
     * - shoulderFL/FR:                    pitch=rx (+rx op L, -rx op R; kanteling +voor), yaw=ry (+rechts/-links), roll=rz (-rz op L, +rz op R; zijwaartse kanteling)
     * - eyelidL/R:                        pitch=rz (sluiten=+rz)
     * - earL/R:                           pitch=rz (voor/achter: gelijk teken), yaw=ry (op/neer: earL +ry / earR -ry)
     * - udder1/2:                         pitch=rz (voor/achter), yaw=ry (zijwaarts), roll=rx
     */
    _applyAnatomicalRot(key, pitch = 0, yaw = 0, roll = 0) {
        if (!key || !this.bones[key]) return;
        if (key === 'pelvis') {
            this._applyLocalRot(key, yaw, roll, pitch);
        } else if (key === 'earL') {
            this._applyLocalRot(key, roll, yaw, pitch);
        } else if (key === 'earR') {
            this._applyLocalRot(key, -roll, -yaw, pitch);
        } else if (key === 'collarFL') {
            this._applyLocalRot(key, -pitch, roll, -yaw);
        } else if (key === 'collarFR') {
            this._applyLocalRot(key, pitch, -roll, yaw);
        } else if (key === 'shoulderFL') {
            this._applyLocalRot(key, pitch, yaw, -roll);
        } else if (key === 'shoulderFR') {
            this._applyLocalRot(key, -pitch, yaw, roll);
        } else {
            // spine*, chest, neck*, head, jaw, tongue*, tail*, legs, eyelid*, udder*
            this._applyLocalRot(key, roll, yaw, pitch);
        }
    }

    _applyLocalRot(key, rx = 0, ry = 0, rz = 0) {
        const b = this.bones[key];
        if (!b) return;
        if (!Number.isFinite(rx) || !Number.isFinite(ry) || !Number.isFinite(rz)) return;
        if (rx === 0 && ry === 0 && rz === 0) return;

        this._markBoneProcedural(b);
        _tempEuler.set(rx, ry, rz, 'XYZ');
        _tempQuat.setFromEuler(_tempEuler);
        b.quaternion.multiply(_tempQuat);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 8. KLOPVASTE GRONDZEKERING / ANTI-SINK GUARD ( research.md & biomechanica )
    // ═══════════════════════════════════════════════════════════════════════════

    _applyGroundContactGuard(dt) {
        // Zijligging en neerlig-transitie hebben hun eigen gekalibreerde rusthoogte
        const gait = this.state.gait;
        const isSternalGroup = (gait === 'lyingSternal' || gait === 'lying' ||
                                gait === 'lyingSleepFlank' || gait === 'downerCow' ||
                                gait === 'downer' || gait === 'fallen');
        if (gait === 'lyingLateral' || gait === 'lyingSleep' || gait === 'lieDown') return;

        // 1. Biomechanische grondzekering voor de snuit & kop (kaakgewricht én werkelijke snuitpunt):
        // Voorkomt dat de snuit of kin onder het maaiveld zakt bij grazen, drinken, dreighouding, hittestress of flank-slaap
        if (this.bones.jaw) {
            this.bones.jaw.getWorldPosition(_tempVecGuard);
            let corr = 0;
            if (_tempVecGuard.y < 0.12) {
                corr = Math.max(corr, (0.12 - _tempVecGuard.y) * 2.5);
            }
            _tempVecGuard.copy(_MUZZLE_TIP_OFFSET);
            this.bones.jaw.localToWorld(_tempVecGuard);
            if (_tempVecGuard.y < 0.025) {
                corr = Math.max(corr, (0.025 - _tempVecGuard.y) * 1.45);
            }
            if (this.bones.tongue3) {
                _tempVecGuard.copy(_TONGUE_TIP_OFFSET);
                this.bones.tongue3.localToWorld(_tempVecGuard);
                if (_tempVecGuard.y < 0.025) {
                    corr = Math.max(corr, (0.025 - _tempVecGuard.y) * 1.45);
                }
            }
            if (corr > 0) {
                const clampedCorr = Math.min(0.55, corr);
                this._applyAnatomicalRot('neck1', -clampedCorr * 0.6, 0, 0);
                this._applyAnatomicalRot('head',  -clampedCorr * 0.4, 0, 0);
            }
        }

        // Tijdens borstligging of de vroege ligfase van opstaan ('standUp') liggen poten opgevouwen op de vloer;
        // bewaak dan het enkelgewricht (hoof*) zodat klauwen niet diep onder Y=0 zakken zonder het lichaam op te tillen
        let useAnkleOnly = isSternalGroup;
        if (gait === 'standUp' && this.bones.pelvis) {
            this.bones.pelvis.getWorldPosition(_tempVecGuard);
            if (_tempVecGuard.y < 0.75) useAnkleOnly = true;
        }
        const floorLimit = isSternalGroup ? -0.005 : -0.002;

        // 2. Biomechanische klauwgrondzekering op werkelijke klauwzool (zool, teen, hiel) én enkelgewricht:
        // Voorkomt dat klauwzolen of sterk gekantelde enkels door het vloervlak zakken
        if (this.bones.root) {
            const hooves = ['hoofFL', 'hoofFR', 'hoofHL', 'hoofHR'];
            let lowestSoleY = 999;
            for (let i = 0; i < hooves.length; i++) {
                const hKey = hooves[i];
                const h = this.bones[hKey];
                if (h) {
                    h.getWorldPosition(_tempVecGuard);
                    if (_tempVecGuard.y < lowestSoleY) lowestSoleY = _tempVecGuard.y;
                    const offs = !useAnkleOnly ? HOOF_SOLE_OFFSETS[hKey] : null;
                    if (offs) {
                        for (let j = 0; j < offs.length; j++) {
                            _tempVecGuard.copy(offs[j]);
                            h.localToWorld(_tempVecGuard);
                            if (_tempVecGuard.y < lowestSoleY) lowestSoleY = _tempVecGuard.y;
                        }
                    }
                }
            }
            if (lowestSoleY < floorLimit) {
                // RigRoot.position ligt in parent Armature-ruimte waar -Z gelijk is aan wereld +Y (omhoog)
                const modelScaleY = (this.model && this.model.scale && this.model.scale.y) ? this.model.scale.y : 1.0;
                this.bones.root.position.z -= (floorLimit - lowestSoleY) * (100 / modelScaleY);
            }
        }
    }

    _updateStatusUI() {
        if (!this.isSelected) return;
        const isEn = (document.documentElement.lang === 'en');
        const gaitNames = isEn ? {
            walk: 'Walk (4-beat)', walkSlow: 'Slow Stride', trot: 'Trot', gallopPlay: 'Spring Pasture Dance',
            idle: 'Standing Idle', idleRest: 'Resting (3-legged)', grazing: 'Grazing',
            eatingBunk: 'Feed Bunk Feeding', eating: 'Feeding', drinking: 'Drinking',
            lieDown: 'Lying Down', standUp: 'Standing Up',
            lying: 'Sternal Recumbency', lyingSternal: 'Sternal Recumbency', lyingLateral: 'Lateral Recumbency',
            lyingSleep: 'Lateral Recumbency', lyingSleepFlank: '💤 Head on Flank (REM)',
            boxHanging: '⚠️ Cubicle Perching', backingUp: 'Backing Up',
            downerCow: '🚨 Downer Cow (Milk Fever)',
        } : {
            walk: 'Lopen (4-takt)', walkSlow: 'Loom stappen (Traag)', trot: 'Draven', gallopPlay: 'Koeiendans / Bokken',
            idle: 'Stilstaan', idleRest: 'Ruststand (3-poten)', grazing: 'Grazen',
            eatingBunk: 'Voerhek vreten', eating: 'Vreten', drinking: 'Drinken',
            lieDown: 'Gaan liggen', standUp: 'Opstaan',
            lying: 'Borstligging', lyingSternal: 'Borstligging', lyingLateral: 'Zijligging (diepe slaap)',
            lyingSleep: 'Zijligging (diepe slaap)', lyingSleepFlank: '💤 Kop op Flank (REM-slaap)',
            boxHanging: '⚠️ Boxhangen (Wachtstand)', backingUp: 'Achteruitlopen',
            downerCow: '🚨 Downer Koe (Melkziekte / Borstligging)',
        };
        const statusEl = document.getElementById('behavior-status');
        if (statusEl) {
            const gaitStr = gaitNames[this.state.gait] || this.state.gait;
            const score = this.state.locomotionScore;
            statusEl.textContent = (score > 1.0 && (this.state.gait === 'walk' || this.state.gait === 'trot'))
                ? `${gaitStr} • Score ${score.toFixed(1)} [${this.state.lameLeg}]`
                : (isEn ? `Behavior: ${gaitStr}` : `Gedrag: ${gaitStr}`);
        }

        const cycleEl = document.getElementById('cycle-indicator');
        if (cycleEl) {
            if (this.state.gait === 'walk' || this.state.gait === 'trot' || this.state.gait === 'gallopPlay') {
                const pct = Math.round(this.walkCyclePhase * 100);
                cycleEl.textContent = isEn ? `Cycle: ${pct}%` : `Cyclus: ${pct}%`;
            } else {
                cycleEl.textContent = isEn ? 'Cycle: —' : 'Cyclus: —';
            }
        }

        // Synchroniseer knoppen in bedieningspaneel
        document.querySelectorAll('.gait-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.gait === this.state.gait);
        });
    }
}
