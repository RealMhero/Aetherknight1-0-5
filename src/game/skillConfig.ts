import type { SpriteIconSpec } from '../utils/iconProcessor';
import { getDualSwordSkillIconSpec, getElfBowSkillIconSpec } from '../utils/iconProcessor';
import type { CharacterClass } from './mapData';
import type { SkillKitId, SkillSlot } from './skills';

export type SkillVfxTheme = 'steel' | 'gold' | 'crimson' | 'azure';

export type DualSwordPosePreset =
  | 'ds_cross_cleave'
  | 'ds_cyclone_spin'
  | 'ds_twin_lunge'
  | 'ds_blossom_flurry'
  | 'ds_crimson_x_slam'
  | 'ds_tempest_vortex'
  | 'ds_ascension_upper'
  | 'ds_phantom_barrage'
  | 'ds_valkyrie_judgement';

export type BowPosePreset =
  | 'bow_emerald_quick'
  | 'bow_wind_volley'
  | 'bow_twin_pierce'
  | 'bow_gale_tornado'
  | 'bow_multi_rain'
  | 'bow_golden_lightning'
  | 'bow_starlight_burst'
  | 'bow_phoenix_strike'
  | 'bow_apocalypse_storm';

export interface SkillMetadata {
  id: string;
  slotIndex: number; // 0-based index for skill bar (0..8 for 9-skill normal, 0..3 for 4-slot seraph)
  level: number; // Required character level (1..50)
  name: string;
  nameTh: string;
  descTh: string;
  goldCost: number;
  castTime: number; // Animation duration in seconds
  cooldown: number; // Cooldown in seconds
  vfxPreset: string;
  vfxTheme: SkillVfxTheme;
  posePreset: DualSwordPosePreset | BowPosePreset | 'legacy';
  legacyKit?: SkillKitId;
  legacySlot?: SkillSlot;
  icon: SpriteIconSpec | string;
  classId: CharacterClass;
  form: 'normal' | 'seraph';
  damageScale: number;
  range: number;
  aoeRadius: number;
}

export const KNIGHT_DUAL_SWORDS_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'knight_ds_1',
    slotIndex: 0,
    level: 1,
    name: 'Twin Steel Cleave',
    nameTh: 'ดาบคู่ผ่าเวหา',
    descTh: 'พุ่งฟันดาบคู่ไขว้เป็นรูปกากบาท ปะทะศัตรูด้านหน้าด้วยประกายเหล็กกล้า',
    goldCost: 0,
    castTime: 0.72,
    cooldown: 3.0,
    vfxPreset: 'steel_cross_cleave',
    vfxTheme: 'steel',
    posePreset: 'ds_cross_cleave',
    icon: getDualSwordSkillIconSpec(0),
    classId: 'knight',
    form: 'normal',
    damageScale: 1.25,
    range: 4.0,
    aoeRadius: 2.6,
  },
  {
    id: 'knight_ds_2',
    slotIndex: 1,
    level: 10,
    name: 'Gilded Cyclone',
    nameTh: 'พายุหมุนดาบทอง',
    descTh: 'หมุนตัวควงดาบคู่ 360 องศารอบตัว สร้างคลื่นแสงสีทอง-เหล็กกล้าตัดเฉือนรอบทิศ',
    goldCost: 600,
    castTime: 0.86,
    cooldown: 4.5,
    vfxPreset: 'gold_cyclone_ring',
    vfxTheme: 'gold',
    posePreset: 'ds_cyclone_spin',
    icon: getDualSwordSkillIconSpec(1),
    classId: 'knight',
    form: 'normal',
    damageScale: 1.45,
    range: 3.5,
    aoeRadius: 3.6,
  },
  {
    id: 'knight_ds_3',
    slotIndex: 2,
    level: 15,
    name: 'Aegis Twin Lunge',
    nameTh: 'แทงทะลวงคู่ผสาน',
    descTh: 'พุ่งทะยานไปข้างหน้าพร้อมแทงดาบคู่ต่อเนื่อง 2 จังหวะเจาะเกราะศัตรู',
    goldCost: 1200,
    castTime: 0.82,
    cooldown: 5.0,
    vfxPreset: 'steel_gold_pierce',
    vfxTheme: 'steel',
    posePreset: 'ds_twin_lunge',
    icon: getDualSwordSkillIconSpec(2),
    classId: 'knight',
    form: 'normal',
    damageScale: 1.65,
    range: 6.2,
    aoeRadius: 2.5,
  },
  {
    id: 'knight_ds_4',
    slotIndex: 3,
    level: 20,
    name: 'Blossom Blade Flurry',
    nameTh: 'ระบำคมดาบสี่ทิศ',
    descTh: 'รัวฟันดาบคู่สลับซ้ายขวา 4 ครั้งซ้อนอย่างฉับไว ปิดท้ายด้วยคลื่นดาบทองคำ',
    goldCost: 2000,
    castTime: 1.04,
    cooldown: 6.0,
    vfxPreset: 'gold_crimson_flurry',
    vfxTheme: 'gold',
    posePreset: 'ds_blossom_flurry',
    icon: getDualSwordSkillIconSpec(3),
    classId: 'knight',
    form: 'normal',
    damageScale: 1.9,
    range: 4.8,
    aoeRadius: 3.2,
  },
  {
    id: 'knight_ds_5',
    slotIndex: 4,
    level: 25,
    name: 'Crimson X-Execution',
    nameTh: 'กากบาทโลหิตสยบปฐพี',
    descTh: 'กระโดดทุบดาบคู่ไขว้ลงสู่พื้นดิน ระเบิดรอยแยกสีแดงชาด-ทองสาดกระจาย',
    goldCost: 3200,
    castTime: 1.0,
    cooldown: 7.0,
    vfxPreset: 'crimson_x_fissure',
    vfxTheme: 'crimson',
    posePreset: 'ds_crimson_x_slam',
    icon: getDualSwordSkillIconSpec(4),
    classId: 'knight',
    form: 'normal',
    damageScale: 2.2,
    range: 4.5,
    aoeRadius: 4.2,
  },
  {
    id: 'knight_ds_6',
    slotIndex: 5,
    level: 30,
    name: 'Solar Tempest Vortex',
    nameTh: 'วังวนดาบสุริยันต์',
    descTh: 'ควงดาบคู่สองรอบต่อเนื่อง ดึงดูดแรงปะทะและฟาดวงแหวนทองคำ-โลหิต',
    goldCost: 5000,
    castTime: 1.12,
    cooldown: 8.5,
    vfxPreset: 'gold_tempest_vortex',
    vfxTheme: 'gold',
    posePreset: 'ds_tempest_vortex',
    icon: getDualSwordSkillIconSpec(5),
    classId: 'knight',
    form: 'normal',
    damageScale: 2.5,
    range: 4.6,
    aoeRadius: 4.6,
  },
  {
    id: 'knight_ds_7',
    slotIndex: 6,
    level: 35,
    name: 'Radiant Ascension',
    nameTh: 'เสยสวรรค์สะท้านฟ้า',
    descTh: 'เหวี่ยงดาบคู่เสยขึ้นกลางอากาศพร้อมกระโดดหมุนตัวฟันผ่าลงพื้น',
    goldCost: 7500,
    castTime: 1.16,
    cooldown: 9.5,
    vfxPreset: 'steel_gold_ascension',
    vfxTheme: 'steel',
    posePreset: 'ds_ascension_upper',
    icon: getDualSwordSkillIconSpec(6),
    classId: 'knight',
    form: 'normal',
    damageScale: 2.85,
    range: 5.5,
    aoeRadius: 4.4,
  },
  {
    id: 'knight_ds_8',
    slotIndex: 7,
    level: 40,
    name: 'Phantom Crimson Barrage',
    nameTh: 'มหายุทธ์ดาบเงาชาด',
    descTh: 'พุ่งรัวคมดาบเงา 5 จังหวะพร้อมปล่อยคลื่นพลังงานเหล็ก-แดงชาดพุ่งไปข้างหน้า',
    goldCost: 11000,
    castTime: 1.24,
    cooldown: 11.0,
    vfxPreset: 'crimson_phantom_barrage',
    vfxTheme: 'crimson',
    posePreset: 'ds_phantom_barrage',
    icon: getDualSwordSkillIconSpec(7),
    classId: 'knight',
    form: 'normal',
    damageScale: 3.3,
    range: 8.5,
    aoeRadius: 4.8,
  },
  {
    id: 'knight_ds_9',
    slotIndex: 8,
    level: 50,
    name: 'Royal Valkyrie Judgement',
    nameTh: 'พิพากษาราชันย์ดาบคู่',
    descTh: 'ท่าไม้ตายสูงสุด Lv.50 ปลดปล่อยคมดาบจักรพรรดิทอง-แดงชาดฟาดผ่ามิติและถล่มวงแหวนอัญมณี',
    goldCost: 18000,
    castTime: 1.52,
    cooldown: 14.0,
    vfxPreset: 'crimson_gold_judgement',
    vfxTheme: 'crimson',
    posePreset: 'ds_valkyrie_judgement',
    icon: getDualSwordSkillIconSpec(8),
    classId: 'knight',
    form: 'normal',
    damageScale: 4.2,
    range: 7.5,
    aoeRadius: 6.2,
  },
];

export const ELF_BOW_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'elf_bow_1',
    slotIndex: 0,
    level: 1,
    name: 'Emerald Quick Shot',
    nameTh: 'ศรเขียวมรกตฉับไว',
    descTh: 'ท่าง้างคันธนูระดับอก ยิงเร็วฉับไวแบบ snap shot และเด้งตัวถอยเล็กน้อย',
    goldCost: 0,
    castTime: 0.72,
    cooldown: 3.0,
    vfxPreset: 'azure_triple_shot',
    vfxTheme: 'azure',
    posePreset: 'bow_emerald_quick',
    icon: getElfBowSkillIconSpec(0),
    classId: 'elf',
    form: 'normal',
    damageScale: 1.2,
    range: 18,
    aoeRadius: 2.2,
  },
  {
    id: 'elf_bow_2',
    slotIndex: 1,
    level: 10,
    name: 'Wind Swift Volley',
    nameTh: 'ฝนศรสายลมคล่องแคล่ว',
    descTh: 'ท่าก้าวเท้าเฉียง ยิงลูกธนูต่อเนื่องเป็นชุดสั้นๆ อย่างคล่องแคล่ว',
    goldCost: 600,
    castTime: 0.86,
    cooldown: 4.5,
    vfxPreset: 'azure_sky_rain',
    vfxTheme: 'azure',
    posePreset: 'bow_wind_volley',
    icon: getElfBowSkillIconSpec(1),
    classId: 'elf',
    form: 'normal',
    damageScale: 1.5,
    range: 18,
    aoeRadius: 3.2,
  },
  {
    id: 'elf_bow_3',
    slotIndex: 2,
    level: 15,
    name: 'Twin Piercing Arrow',
    nameTh: 'ศรคู่ทะลวง',
    descTh: 'ท่าหมุนลำตัวบิดเอวเล็กน้อย ปล่อยศรคู่เจาะทะลุเส้นตรง',
    goldCost: 1200,
    castTime: 0.82,
    cooldown: 5.0,
    vfxPreset: 'steel_gold_pierce',
    vfxTheme: 'azure',
    posePreset: 'bow_twin_pierce',
    icon: getElfBowSkillIconSpec(2),
    classId: 'elf',
    form: 'normal',
    damageScale: 1.8,
    range: 20,
    aoeRadius: 2.6,
  },
  {
    id: 'elf_bow_4',
    slotIndex: 3,
    level: 20,
    name: 'Gale Tornado Shot',
    nameTh: 'พายุศรทอร์นาโด',
    descTh: 'ท่าดึงสายธนูเต็มแรงโน้มตัวไปด้านหลังเล็กน้อยก่อนดีดปล่อยพลัง',
    goldCost: 2000,
    castTime: 1.0,
    cooldown: 6.0,
    vfxPreset: 'azure_ground_spears',
    vfxTheme: 'azure',
    posePreset: 'bow_gale_tornado',
    icon: getElfBowSkillIconSpec(3),
    classId: 'elf',
    form: 'normal',
    damageScale: 2.1,
    range: 16,
    aoeRadius: 4.2,
  },
  {
    id: 'elf_bow_5',
    slotIndex: 4,
    level: 25,
    name: 'Multi-Arrow Rain',
    nameTh: 'ฝนศรโปรยปราย',
    descTh: 'ท่าเงยหน้ายกคันธนูทำมุมเฉียงขึ้นฟ้า ดึงสายธนูโปรยกระสุนศร',
    goldCost: 3200,
    castTime: 1.04,
    cooldown: 7.0,
    vfxPreset: 'azure_radial_spin',
    vfxTheme: 'azure',
    posePreset: 'bow_multi_rain',
    icon: getElfBowSkillIconSpec(4),
    classId: 'elf',
    form: 'normal',
    damageScale: 2.4,
    range: 18,
    aoeRadius: 4.8,
  },
  {
    id: 'elf_bow_6',
    slotIndex: 5,
    level: 30,
    name: 'Golden Lightning Arrow',
    nameTh: 'ศรอัสนีสีทอง',
    descTh: 'ท่าตั้งท่ามั่นคง ดึงสายธนูอัดประจุไฟฟ้าก่อนยิงกระชากแรง',
    goldCost: 5000,
    castTime: 1.12,
    cooldown: 8.5,
    vfxPreset: 'azure_seraph_1',
    vfxTheme: 'gold',
    posePreset: 'bow_golden_lightning',
    icon: getElfBowSkillIconSpec(5),
    classId: 'elf',
    form: 'normal',
    damageScale: 2.8,
    range: 20,
    aoeRadius: 4.5,
  },
  {
    id: 'elf_bow_7',
    slotIndex: 6,
    level: 35,
    name: 'Celestial Starlight Burst',
    nameTh: 'ระเบิดศรดวงดาว',
    descTh: 'ท่ายกธนูเล็งตรงด้วยท่าทางสง่างาม ปล่อยศรแสงดาวระเบิดเป้าหมาย',
    goldCost: 7500,
    castTime: 1.16,
    cooldown: 9.5,
    vfxPreset: 'azure_seraph_2',
    vfxTheme: 'azure',
    posePreset: 'bow_starlight_burst',
    icon: getElfBowSkillIconSpec(6),
    classId: 'elf',
    form: 'normal',
    damageScale: 3.2,
    range: 22,
    aoeRadius: 5.2,
  },
  {
    id: 'elf_bow_8',
    slotIndex: 7,
    level: 40,
    name: 'Winged Phoenix Strike',
    nameTh: 'ศรเพลิงฟีนิกซ์',
    descTh: 'ท่ากระโดดลอยตัวหรือกางปีก/ออร่าด้านหลัง ง้างธนูยิงศรเปลวเพลิงฟีนิกซ์',
    goldCost: 11000,
    castTime: 1.24,
    cooldown: 11.0,
    vfxPreset: 'crimson_phantom_barrage',
    vfxTheme: 'crimson',
    posePreset: 'bow_phoenix_strike',
    icon: getElfBowSkillIconSpec(7),
    classId: 'elf',
    form: 'normal',
    damageScale: 3.6,
    range: 22,
    aoeRadius: 5.8,
  },
  {
    id: 'elf_bow_9',
    slotIndex: 8,
    level: 50,
    name: 'Divine Apocalypse Bow Storm',
    nameTh: 'มหาพายุศรศักดิ์สิทธิ์',
    descTh: 'ท่าไม้ตายขั้นสูงสุดในร่างแปลง กางปีกเต็มที่ ดึงธนูแสงศักดิ์สิทธิ์ปล่อยพายุศร',
    goldCost: 18000,
    castTime: 1.52,
    cooldown: 14.0,
    vfxPreset: 'crimson_gold_judgement',
    vfxTheme: 'gold',
    posePreset: 'bow_apocalypse_storm',
    icon: getElfBowSkillIconSpec(8),
    classId: 'elf',
    form: 'normal',
    damageScale: 4.2,
    range: 25,
    aoeRadius: 6.8,
  },
];

export const KNIGHT_SERAPH_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'knight_seraph_1',
    slotIndex: 0,
    level: 1,
    name: 'Seraphic Wing Burst',
    nameTh: 'สยายปีกเทพระเบิดพลัง',
    descTh: 'ปลดปล่อยคลื่นปีกเทวทูตสาดสายฟ้าศักดิ์สิทธิ์รอบกาย',
    goldCost: 0,
    castTime: 1.08,
    cooldown: 3.5,
    vfxPreset: 'azure_seraph_1',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_sword',
    legacySlot: 1,
    icon: '/ui/skills/seraph_sword_1.webp',
    classId: 'knight',
    form: 'seraph',
    damageScale: 1.8,
    range: 5.0,
    aoeRadius: 5.2,
  },
  {
    id: 'knight_seraph_2',
    slotIndex: 1,
    level: 1,
    name: 'Radiant Twin Cleave',
    nameTh: 'ดาบแสงเทวทูตผ่าคู่',
    descTh: 'ฟาดคมดาบแสงซ้าย-ขวาต่อเนื่องพร้อมคลื่นอัสนี',
    goldCost: 0,
    castTime: 0.9,
    cooldown: 5.0,
    vfxPreset: 'azure_seraph_2',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_sword',
    legacySlot: 2,
    icon: '/ui/skills/seraph_sword_2.webp',
    classId: 'knight',
    form: 'seraph',
    damageScale: 2.1,
    range: 6.0,
    aoeRadius: 3.8,
  },
  {
    id: 'knight_seraph_3',
    slotIndex: 2,
    level: 1,
    name: 'Archangel Plunge',
    nameTh: 'เหินเวหาทุบปฐพี',
    descTh: 'ทะยานขึ้นฟ้าแล้วทุบดาบคู่เทวทูตลงกระแทกพื้น',
    goldCost: 0,
    castTime: 1.24,
    cooldown: 6.5,
    vfxPreset: 'azure_seraph_3',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_sword',
    legacySlot: 3,
    icon: '/ui/skills/seraph_sword_3.webp',
    classId: 'knight',
    form: 'seraph',
    damageScale: 2.5,
    range: 6.0,
    aoeRadius: 5.4,
  },
  {
    id: 'knight_seraph_4',
    slotIndex: 3,
    level: 1,
    name: 'Divine God Sword Drop',
    nameTh: 'มหาวชิระเทพลงทัณฑ์',
    descTh: 'รัวฟัน 5 จังหวะแล้วอัญเชิญดาบเทพยักษ์ฟาดจากฟากฟ้า',
    goldCost: 0,
    castTime: 1.52,
    cooldown: 9.0,
    vfxPreset: 'azure_seraph_4',
    vfxTheme: 'gold',
    posePreset: 'legacy',
    legacyKit: 'seraph_sword',
    legacySlot: 4,
    icon: '/ui/skills/seraph_sword_4.webp',
    classId: 'knight',
    form: 'seraph',
    damageScale: 3.6,
    range: 8.0,
    aoeRadius: 7.2,
  },
];

export const ELF_SERAPH_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'elf_seraph_1',
    slotIndex: 0,
    level: 1,
    name: 'Valkyrie Wing Arrow',
    nameTh: 'ศรปีกแสงสวรรค์',
    descTh: 'ยิงศรเทพขนาดยักษ์พร้อมคลื่นปีกแสงศักดิ์สิทธิ์',
    goldCost: 0,
    castTime: 0.92,
    cooldown: 3.5,
    vfxPreset: 'azure_seraph_bow_1',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_bow',
    legacySlot: 1,
    icon: '/ui/skills/seraph_bow_1.webp',
    classId: 'elf',
    form: 'seraph',
    damageScale: 2.0,
    range: 20,
    aoeRadius: 3.5,
  },
  {
    id: 'elf_seraph_2',
    slotIndex: 1,
    level: 1,
    name: 'Celestial Lance Drop',
    nameTh: 'ศรยักษ์พิพากษา',
    descTh: 'อัญเชิญมหาศรเทพขนาดยักษ์พุ่งลงจากท้องฟ้า',
    goldCost: 0,
    castTime: 1.14,
    cooldown: 5.0,
    vfxPreset: 'azure_seraph_bow_2',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_bow',
    legacySlot: 2,
    icon: '/ui/skills/seraph_bow_2.webp',
    classId: 'elf',
    form: 'seraph',
    damageScale: 2.5,
    range: 20,
    aoeRadius: 6.5,
  },
  {
    id: 'elf_seraph_3',
    slotIndex: 2,
    level: 1,
    name: 'Astral Step Volley',
    nameTh: 'ย่างก้าวดาราสังหาร',
    descTh: 'หมุนตัวถอยหลังยิงศรเวทสายฟ้า 3 นัดต่อเนื่อง',
    goldCost: 0,
    castTime: 1.38,
    cooldown: 6.5,
    vfxPreset: 'azure_seraph_bow_3',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_bow',
    legacySlot: 3,
    icon: '/ui/skills/seraph_bow_3.webp',
    classId: 'elf',
    form: 'seraph',
    damageScale: 2.7,
    range: 20,
    aoeRadius: 3.2,
  },
  {
    id: 'elf_seraph_4',
    slotIndex: 3,
    level: 1,
    name: 'Lightning Prison Cage',
    nameTh: 'กรงขังอัสนีบาตเทพ',
    descTh: 'กางวงเวทขังศัตรูด้วยเสาสายฟ้าและบีบอัดระเบิดพลังสูงสุด',
    goldCost: 0,
    castTime: 2.12,
    cooldown: 9.0,
    vfxPreset: 'azure_seraph_bow_4',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_bow',
    legacySlot: 4,
    icon: '/ui/skills/seraph_bow_4.webp',
    classId: 'elf',
    form: 'seraph',
    damageScale: 3.8,
    range: 18,
    aoeRadius: 6.8,
  },
];

export const ALL_SKILLS: readonly SkillMetadata[] = [
  ...KNIGHT_DUAL_SWORDS_SKILLS,
  ...ELF_BOW_SKILLS,
  ...KNIGHT_SERAPH_SKILLS,
  ...ELF_SERAPH_SKILLS,
];

const SKILL_BY_ID = new Map<string, SkillMetadata>(ALL_SKILLS.map((s) => [s.id, s]));

export function getSkillById(id: string | null | undefined): SkillMetadata | null {
  if (!id) return null;
  return SKILL_BY_ID.get(id) ?? null;
}

export function getDefaultLearnedSkills(characterClass: CharacterClass): string[] {
  return characterClass === 'elf' ? ['elf_bow_1'] : ['knight_ds_1'];
}

export function getLearnableSkillsForClass(characterClass: CharacterClass): readonly SkillMetadata[] {
  return characterClass === 'elf' ? ELF_BOW_SKILLS : KNIGHT_DUAL_SWORDS_SKILLS;
}

export function getSkillsForClassAndForm(
  characterClass: CharacterClass,
  form: 'normal' | 'seraph',
): readonly SkillMetadata[] {
  if (form === 'seraph') {
    return characterClass === 'elf' ? ELF_SERAPH_SKILLS : KNIGHT_SERAPH_SKILLS;
  }
  return characterClass === 'elf' ? ELF_BOW_SKILLS : KNIGHT_DUAL_SWORDS_SKILLS;
}

export function getActiveBarSkillsForState(
  characterClass: CharacterClass,
  weaponMode: 'sword' | 'bow',
  transformed: boolean,
): readonly SkillMetadata[] {
  if (transformed) {
    if (characterClass === 'elf' || weaponMode === 'bow') {
      return ELF_SERAPH_SKILLS;
    }
    return KNIGHT_SERAPH_SKILLS;
  }
  if (characterClass === 'elf' || weaponMode === 'bow') {
    return ELF_BOW_SKILLS;
  }
  return KNIGHT_DUAL_SWORDS_SKILLS;
}
