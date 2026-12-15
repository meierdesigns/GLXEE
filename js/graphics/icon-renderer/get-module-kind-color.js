"use strict";

// Category icons as vectors; applied game-wide by IconRenderer.vectorIconUrl (also used by the Dev Library).
window.VF_VECTOR_ICONS = {
    body: {
    // UI icons (navigation, menu, station)
    v_bell: '<path d="M6 17 V11 C6 7 8.5 4 12 4 S18 7 18 11 V17 L20 19 H4 Z" fill="currentColor" fill-opacity=".4"/><path d="M10 22 H14"/>',
    v_lock: '<rect x="5" y="11" width="14" height="10" fill="currentColor" fill-opacity=".4"/><path d="M8 11 V7.5 C8 2.5 16 2.5 16 7.5 V11 M12 15 V17"/>',
    v_key: '<circle cx="7.5" cy="12" r="4.5" fill="currentColor" fill-opacity=".4"/><path d="M12 12 H22 M18 12 V16 M21 12 V15"/>',
    v_target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/>',
    v_bolt: '<path d="M13 2 L5 13 H11 L10 22 L19 10 H13 Z" fill="currentColor" fill-opacity=".4"/>',
    v_atom: '<ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/><circle cx="12" cy="12" r="1.5" fill="currentColor" fill-opacity=".4"/>',
    v_crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2 V8 M12 16 V22 M2 12 H8 M16 12 H22"/>',
    v_cart: '<path d="M2 4 H5 L8 16 H19 L21 7 H6" fill="currentColor" fill-opacity=".4"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/>',
    v_scroll: '<path d="M6 3 H19 V18 C19 22 14 22 14 18 H4 C4 22 6 22 8 22 H16 M6 3 V18"/><path d="M9 8 H16 M9 12 H16"/>',
    v_chat: '<path d="M3 4 H21 V16 H11 L6 21 V16 H3 Z" fill="currentColor" fill-opacity=".4"/><path d="M7 9 H17 M7 12 H13"/>',
    v_door: '<path d="M10 4 H4 V20 H10 M9 12 H21 M17 8 L21 12 L17 16"/>',
    v_power: '<path d="M12 3 V12 M7 6 C1 11 4 21 12 21 S23 11 17 6"/>',
    v_info: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4"/><path d="M12 11 V17 M12 7 V7.5"/>',
    v_question: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4"/><path d="M9.5 9.5 C9.5 6 15 6 15 9.5 C15 12 12 12 12 14.5 M12 17.5 V18"/>',
    v_skull: '<path d="M5 12 C3 1 21 1 19 12 L16 15 V20 H8 V15 Z" fill="currentColor" fill-opacity=".4"/><circle cx="9" cy="10" r="1.8"/><circle cx="15" cy="10" r="1.8"/><path d="M12 17 V20"/>',
    v_factory: '<path d="M3 21 V9 L9 13 V9 L15 13 V4 H20 V21 Z" fill="currentColor" fill-opacity=".4"/><path d="M7 17 H9 M13 17 H15"/>',
    v_home: '<path d="M3 11 L12 3 L21 11 M5 10 V21 H19 V10" fill="currentColor" fill-opacity=".4"/><path d="M10 21 V15 H14 V21"/>',
    v_gear: '<circle cx="12" cy="12" r="6.5" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2 V5.5 M12 18.5 V22 M2 12 H5.5 M18.5 12 H22 M5 5 L7.4 7.4 M16.6 16.6 L19 19 M19 5 L16.6 7.4 M7.4 16.6 L5 19"/>',
    v_box: '<path d="M12 3 L21 7.5 V16.5 L12 21 L3 16.5 V7.5 Z" fill="currentColor" fill-opacity=".4"/><path d="M3 7.5 L12 12 L21 7.5 M12 12 V21"/>',
    v_map: '<path d="M3 6 L9 3 L15 6 L21 3 V18 L15 21 L9 18 L3 21 Z" fill="currentColor" fill-opacity=".4"/><path d="M9 3 V18 M15 6 V21"/>',
    v_compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5 L13.5 13.5 L8.5 15.5 L10.5 10.5 Z" fill="currentColor" fill-opacity=".4"/>',
    v_planet: '<circle cx="12" cy="12" r="6.5" fill="currentColor" fill-opacity=".4"/><path d="M5.8 10 C1 13 1 17 6 15.5 S16 12 19 9.5 C23 6 20 4.5 16.5 6.4"/>',
    v_rocket: '<path d="M12 2 C17 6 17 12 15 17 H9 C7 12 7 6 12 2 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="9" r="2"/><path d="M9 13 L5 19 L9 17 M15 13 L19 19 L15 17 M12 19 V22"/>',
    v_flag: '<path d="M5 3 V22"/><path d="M5 4 H20 L16.5 9 L20 14 H5 Z" fill="currentColor" fill-opacity=".4"/>',
    v_trophy: '<path d="M7 3 H17 V9 C17 16 7 16 7 9 Z" fill="currentColor" fill-opacity=".4"/><path d="M7 5 H3 C3 10 5 11 8 11 M17 5 H21 C21 10 19 11 16 11 M12 14 V19 M8 21 H16"/>',
    v_clock: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4"/><path d="M12 6.5 V12 L16 14.5"/>',
    v_wrench: '<path d="M14 3 C10 4 9 8 10.5 10.5 L3 18 L6 21 L13.500 13.500 C16 15 20 14 21 10 L17 12 L12 7 Z" fill="currentColor" fill-opacity=".4"/>',
    v_sword: '<path d="M4 20 L19 5 V3 H21 V5 L7 20 M6 13 L11 18 M3 21 L7 17"/>',
    v_navshield: '<path d="M12 3 L20 6 V12 C20 17 16.5 20 12 22 C7.5 20 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".4"/>',
    v_coin: '<path d="M7 3 H17 L22 12 L17 21 H7 L2 12 Z" fill="currentColor" fill-opacity=".4"/><path d="M12 7 L16 12 L12 17 L8 12 Z" fill="currentColor"/><path d="M7 3 L8.5 6 M17 3 L15.5 6 M7 21 L8.5 18 M17 21 L15.5 18"/>',
    v_chart: '<path d="M3 3 V21 H21"/><rect x="6" y="13" width="3" height="5" fill="currentColor" fill-opacity=".4"/><rect x="11" y="8" width="3" height="10" fill="currentColor" fill-opacity=".4"/><rect x="16" y="5" width="3" height="13" fill="currentColor" fill-opacity=".4"/>',
    v_user: '<circle cx="12" cy="8" r="4" fill="currentColor" fill-opacity=".4"/><path d="M4 21 C4 11 20 11 20 21 Z" fill="currentColor" fill-opacity=".4"/>',
    v_users: '<circle cx="9" cy="8" r="3.5" fill="currentColor" fill-opacity=".4"/><path d="M2 20 C2 12 16 12 16 20 Z" fill="currentColor" fill-opacity=".4"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14 C21 14 22 17 22 20"/>',
    v_book: '<path d="M12 6 C9 3 5 3 3 4 V19 C6 18 9 18 12 21 C15 18 18 18 21 19 V4 C19 3 15 3 12 6 V21"/>',
    v_list: '<path d="M9 6 H21 M9 12 H21 M9 18 H21"/><rect x="3" y="4.5" width="3" height="3" fill="currentColor" fill-opacity=".4"/><rect x="3" y="10.5" width="3" height="3" fill="currentColor" fill-opacity=".4"/><rect x="3" y="16.5" width="3" height="3" fill="currentColor" fill-opacity=".4"/>',
    v_grid: '<rect x="3" y="3" width="7.5" height="7.5" fill="currentColor" fill-opacity=".4"/><rect x="13.5" y="3" width="7.5" height="7.5"/><rect x="3" y="13.5" width="7.5" height="7.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" fill="currentColor" fill-opacity=".4"/>',
    v_layout: '<rect x="3" y="4" width="18" height="16"/><path d="M3 9 H21 M10 9 V20"/>',
    v_sliders: '<path d="M6 3 V21 M12 3 V21 M18 3 V21"/><rect x="4" y="13" width="4" height="3" fill="currentColor" fill-opacity=".4"/><rect x="10" y="6" width="4" height="3" fill="currentColor" fill-opacity=".4"/><rect x="16" y="11" width="4" height="3" fill="currentColor" fill-opacity=".4"/>',
    v_eye: '<path d="M2 12 C7 3.500 17 3.500 22 12 C17 20.500 7 20.500 2 12 Z"/><circle cx="12" cy="12" r="3.4" fill="currentColor" fill-opacity=".4"/>',
    v_navstar: '<path d="M12 2.5 L14.9 8.8 L21.5 9.5 L16.6 14 L18 20.7 L12 17.3 L6 20.7 L7.4 14 L2.5 9.5 L9.1 8.8 Z" fill="currentColor" fill-opacity=".4"/>',
    v_heart: '<path d="M12 21 C-2 11 5 -1 12 6.500 C19 -1 26 11 12 21 Z" fill="currentColor" fill-opacity=".4"/>',
    v_station: '<circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity=".4"/><ellipse cx="12" cy="12" rx="10" ry="4"/><path d="M12 2 V8 M12 16 V22"/>',
    v_hangar: '<path d="M2 21 V10 L12 3 L22 10 V21 M2 21 H22"/><path d="M12 10 L17 19 L12 17 L7 19 Z" fill="currentColor" fill-opacity=".4"/>',
    v_blueprint: '<rect x="3" y="3" width="18" height="18"/><path d="M3 9 H21 M9 3 V21"/><rect x="12" y="12" width="6" height="6" fill="currentColor" fill-opacity=".4"/>',
    v_teleport: '<ellipse cx="12" cy="19" rx="8" ry="2.500"/><path d="M12 2 V13 M8 9 L12 13 L16 9 M6 5 V13 M18 5 V13"/>',
    v_keyboard: '<rect x="2" y="6" width="20" height="12" fill="currentColor" fill-opacity=".4"/><path d="M6 10 H6.500 M10 10 H10.500 M14 10 H14.500 M18 10 H18.500 M7 14 H17"/>',
    v_load: '<path d="M3 6 H9 L11 8 H21 V20 H3 Z" fill="currentColor" fill-opacity=".4"/><path d="M12 11 V17 M9 14 L12 17 L15 14"/>',
    v_assets: '<rect x="3" y="4" width="18" height="16"/><circle cx="9" cy="10" r="2" fill="currentColor" fill-opacity=".4"/><path d="M3 18 L9 13 L13 16 L16 13 L21 18"/>',
    v_audio: '<path d="M3 9 H7 L13 4 V20 L7 15 H3 Z" fill="currentColor" fill-opacity=".4"/><path d="M16 9 C18 10.500 18 13.500 16 15 M19 6 C23 9 23 15 19 18"/>',
    v_music: '<path d="M9 18 V5 L19 3 V16"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor" fill-opacity=".4"/><circle cx="16.5" cy="16" r="2.5" fill="currentColor" fill-opacity=".4"/>',
    v_menuretry: '<path d="M19 12 C19 21 5 21 5 12 S12 3 15.500 6 M15 2.500 V7 H19.500"/>',
    // Asset-Gen TYPE list
    agtportrait: '<circle cx="12" cy="8" r="4" fill="currentColor" fill-opacity=".4"/><path d="M4 21 C4 15.5 8 13.5 12 13.5 C16 13.5 20 15.5 20 21 Z"/>',
    agtbackdrop: '<rect x="3" y="4" width="18" height="16"/><circle cx="9" cy="10" r="2" fill="currentColor" fill-opacity=".5"/><path d="M3 18 L9 13 L13 16 L16 13 L21 18"/>',
    agtfaction: '<path d="M5 3 V22"/><path d="M5 4 H20 L16.5 9 L20 14 H5 Z" fill="currentColor" fill-opacity=".4"/>',
    agtitem: '<path d="M12 3 L21 7.5 V16.5 L12 21 L3 16.5 V7.5 Z" fill="currentColor" fill-opacity=".35"/><path d="M3 7.5 L12 12 L21 7.5 M12 12 V21 M7.5 5.2 L16.5 9.8"/>',
    agtshot: '<path d="M12 2 C15 5 15.5 8 15.5 11 V14 H8.5 V11 C8.5 8 9 5 12 2 Z" fill="currentColor" fill-opacity=".4"/><path d="M9 17 V21 M12 17 V23 M15 17 V21"/>',
    agtgalaxy: '<circle cx="12" cy="12" r="2.5" fill="currentColor" fill-opacity=".6"/><path d="M12 7 C17 6 20 9 20 13 C20 18 15 21 10 20 M12 17 C7 18 4 15 4 11 C4 6 9 3 14 4"/>',
    agtweapon: '<path d="M3 9 H17 V13 H11 L9 19 H5 L6.5 13 H3 Z" fill="currentColor" fill-opacity=".4"/><path d="M17 11 H21 M13 13 V16 H11"/>',
    agtability: '<path d="M13 2 L5 13 H11 L10 22 L19 10 H13 Z" fill="currentColor" fill-opacity=".45"/>',
    agtmount: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity=".5"/><path d="M12 1.5 V6 M12 18 V22.5 M1.5 12 H6 M18 12 H22.5"/>',
    agtship: '<path d="M12 2 L16 10 L22 15 V18 L15 16 L14 21 H10 L9 16 L2 18 V15 L8 10 Z" fill="currentColor" fill-opacity=".4"/>',
    agtsegment: '<rect x="8" y="2.5" width="8" height="6" fill="currentColor" fill-opacity=".4"/><rect x="3" y="11" width="6" height="7"/><rect x="15" y="11" width="6" height="7"/><rect x="10.5" y="11" width="3" height="10.5"/>',
    agtenemy: '<path d="M12 22 L8 14 L2 9 V6 L9 8 L10 3 H14 L15 8 L22 6 V9 L16 14 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="11" r="1.8" fill="currentColor"/>',
    agtplanet: '<circle cx="12" cy="12" r="6.5" fill="currentColor" fill-opacity=".4"/><path d="M5.8 10 C2.5 12.5 1.5 15 2.8 16 C5 17.8 12 15.5 17 12 C21 9 22.5 6.5 21.2 5.8 C20 5 18 5.6 16.5 6.4"/>',
    agtenvironment: '<path d="M2 20 L9 8 L13.5 15 L16 11 L22 20 Z" fill="currentColor" fill-opacity=".4"/><circle cx="17.5" cy="5" r="2.2"/>',
    agtstation: '<ellipse cx="12" cy="12" rx="10" ry="4.5"/><rect x="9" y="6" width="6" height="12" fill="currentColor" fill-opacity=".4"/><path d="M12 6 V2.5 M12 18 V21.5 M9.5 3 H14.5"/><circle cx="12" cy="12" r="1.4"/>',
    agtobstacle: '<path d="M3 15 L6 7 L12 3.5 L19 7 L21 15 L15 21 L8 20 Z" fill="currentColor" fill-opacity=".4"/><circle cx="10" cy="10" r="1.8"/><circle cx="15" cy="15" r="2.4"/>',
    agticon: '<rect x="3" y="3" width="7.5" height="7.5" fill="currentColor" fill-opacity=".4"/><circle cx="17.2" cy="6.8" r="3.9"/><path d="M6.8 13.5 L10.8 21 H2.8 Z"/><rect x="13.5" y="13.5" width="7.5" height="7.5"/>',
    agtbezel: '<rect x="2.5" y="4" width="19" height="16"/><rect x="6.5" y="8" width="11" height="8" fill="currentColor" fill-opacity=".35"/>',
    weapons: '<path d="M4 20 L20 4 M14 4 H20 V10 M6 12 L12 18 M3 21 L7 17"/><circle cx="19" cy="5" r="1.6" fill="currentColor"/>',
    defense: '<path d="M12 3 L20 6 V12 C20 17 16.5 20 12 22 C7.5 20 4 17 4 12 V6 Z"/><path d="M12 7 V17 M8 11 H16"/>',
    tune: '<path d="M4 7 H20 M4 17 H20"/><circle cx="9" cy="7" r="2.6" fill="currentColor" fill-opacity=".5"/><circle cx="15" cy="17" r="2.6" fill="currentColor" fill-opacity=".5"/>',
    cog: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5 V5.5 M12 18.5 V21.5 M2.5 12 H5.5 M18.5 12 H21.5 M5.3 5.3 L7.4 7.4 M16.6 16.6 L18.7 18.7 M18.7 5.3 L16.6 7.4 M7.4 16.6 L5.3 18.7"/>',
    play: '<path d="M7 4 L20 12 L7 20 Z" fill="currentColor" fill-opacity=".5"/>',
    star: '<path d="M12 2.5 L14.9 8.8 L21.5 9.5 L16.6 14 L18 20.7 L12 17.3 L6 20.7 L7.4 14 L2.5 9.5 L9.1 8.8 Z" fill="currentColor" fill-opacity=".45"/>',
    retry: '<path d="M19 12 A7 7 0 1 1 15.5 6"/><path d="M15 2.5 V7 H19.5" fill="none"/>',
    shield: '<path d="M12 3 C15.5 5 18.5 5.4 20 5.4 C20 12 17.2 18 12 21 C6.8 18 4 12 4 5.4 C5.5 5.4 8.5 5 12 3 Z" fill="currentColor" fill-opacity=".4"/><path d="M8.2 12 A4 4 0 0 1 15.8 12 M12 7.5 V9.5"/>',
    armor: '<path d="M12 2 L21 6.5 V13.5 L12 22 L3 13.5 V6.5 Z" fill="currentColor" fill-opacity=".35"/><path d="M12 7 L16.5 9.2 V12.8 L12 17 L7.5 12.8 V9.2 Z"/>',
    agref: '<rect x="3" y="4" width="18" height="16"/><circle cx="9" cy="10" r="2" fill="currentColor" fill-opacity=".5"/><path d="M3 18 L9 13 L13 16 L16 13 L21 18"/>',
    aglook: '<path d="M2 12 C5 6 8.5 5 12 5 C15.5 5 19 6 22 12 C19 18 15.5 19 12 19 C8.5 19 5 18 2 12 Z"/><circle cx="12" cy="12" r="3.4" fill="currentColor" fill-opacity=".5"/>',
    aglight: '<circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity=".5"/><path d="M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M5 5 L7 7 M17 17 L19 19 M19 5 L17 7 M7 17 L5 19"/>',
    agbg: '<path d="M12 3 L22 8 L12 13 L2 8 Z" fill="currentColor" fill-opacity=".4"/><path d="M2 12.5 L12 17.5 L22 12.5 M2 17 L12 22 L22 17"/>',
    agtab: '<rect x="3" y="5" width="18" height="14"/><path d="M3 9 H21 M8 5 V9"/>',
    agclose: '<path d="M5 5 L19 19 M19 5 L5 19"/>',
    agcheck: '<path d="M4 12.5 L9.5 18 L20 6.5" stroke-width="2.6"/>',
    vf_shotLaser: '<path d="M10 5 L12 2 L14 5 V19 L12 22 L10 19 Z" fill="currentColor" fill-opacity=".45"/>',
    vf_shotLaserTwin: '<path d="M5 6 L7 3 L9 6 V18 L7 21 L5 18 Z" fill="currentColor" fill-opacity=".45"/><path d="M15 6 L17 3 L19 6 V18 L17 21 L15 18 Z" fill="currentColor" fill-opacity=".45"/>',
    vf_shotRailgun: '<path d="M11 2 H13 V22 H11 Z" fill="currentColor" fill-opacity=".45"/><path d="M6 8 H9 M15 8 H18 M6 13 H9 M15 13 H18 M6 18 H9 M15 18 H18"/>',
    vf_shotSpread: '<circle cx="12" cy="5" r="2.2" fill="currentColor" fill-opacity=".45"/><circle cx="5" cy="8" r="2.2" fill="currentColor" fill-opacity=".45"/><circle cx="19" cy="8" r="2.2" fill="currentColor" fill-opacity=".45"/><path d="M12 21 V10 M11 21 L6 11 M13 21 L18 11"/>',
    vf_shotRapid: '<path d="M7 9 L12 3 L17 9"/><path d="M7 15 L12 9 L17 15"/><path d="M7 21 L12 15 L17 21"/>',
    vf_shotPlasma: '<circle cx="12" cy="9" r="6" fill="currentColor" fill-opacity=".45"/><circle cx="12" cy="9" r="2"/><path d="M8 16 L10 22 M12 16 V22 M16 16 L14 22"/>',
    vf_shotMissile: '<path d="M12 2 C15 5 15 9 15 14 H9 C9 9 9 5 12 2 Z" fill="currentColor" fill-opacity=".45"/><path d="M9 12 L5 18 H9 M15 12 L19 18 H15 M10 17 L12 22 L14 17"/>',
    vf_shotIon: '<circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity=".45"/><path d="M12 2 L10 7 L13 8 M12 22 L14 17 L11 16 M2 12 L7 14 L8 11 M22 12 L17 10 L16 13"/>',
    vf_shotWave: '<path d="M4 9 Q12 1 20 9 M4 15 Q12 7 20 15 M4 21 Q12 13 20 21"/>',
    vf_shotBurst: '<path d="M12 2 L14.5 9 L22 12 L14.5 14.5 L12 22 L9.5 14.5 L2 12 L9.5 9 Z" fill="currentColor" fill-opacity=".45"/>',
    vf_shotPierce: '<path d="M12 2 L16 9 H14 V22 H10 V9 H8 Z" fill="currentColor" fill-opacity=".45"/><path d="M4 13 H8 M16 13 H20"/>',
    vf_shotClawBeam: '<path d="M5 3 Q3 12 8 21 M12 2 Q10 12 13 22 M19 3 Q17 11 18 21"/>',
    vf_shotNova: '<circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity=".45"/><path d="M12 2 V6 M12 18 V22 M2 12 H6 M18 12 H22 M5 5 L8 8 M16 16 L19 19 M19 5 L16 8 M8 16 L5 19"/>',
    vf_ability_shield_generator: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".45"/><circle cx="12" cy="12" r="3"/>',
    vf_ability_energy_shield: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".45"/><path d="M13 6 L9 13 H12 L11 18 L15 11 H12 Z"/>',
    vf_ability_adaptive_shield: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".45"/><path d="M8 11 H16 M13 8 L16 11 M16 14 H8 M11 17 L8 14"/>',
    vf_ability_shield_regen: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".45"/><path d="M12 8 V16 M8 12 H16"/>',
    vf_ability_capacitor_shield: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".45"/><path d="M8 10 H16 M8 14 H16"/>',
    vf_ability_heavy_armor: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".45"/><path d="M4 10 H20 M12 10 V22"/>',
    vf_ability_massive_armor: '<path d="M3 4 H21 V15 L12 22 L3 15 Z" fill="currentColor" fill-opacity=".45"/><path d="M3 10 H21 M9 4 V10 M15 10 V18"/>',
    vf_ability_evasion_boost: '<path d="M13 4 L21 12 L13 20 M7 4 L15 12 L7 20 M2 12 H8"/>',
    vf_ability_agile_maneuver: '<path d="M4 20 C4 12 20 14 20 5 M15 5 H20 V10"/>',
    vf_ability_high_speed: '<path d="M2 8 H8 M3 12 H10 M2 16 H8"/><path d="M12 5 L22 12 L12 19 L15 12 Z" fill="currentColor" fill-opacity=".45"/>',
    vf_ability_rapid_fire: '<path d="M6 4 L9 9 V20 H3 V9 Z M18 4 L21 9 V20 H15 V9 Z" fill="currentColor" fill-opacity=".45"/><path d="M12 2 L14 7 V17 H10 V7 Z" fill="currentColor" fill-opacity=".45"/>',
    vf_ability_powerful_cannon: '<path d="M8 3 H16 V15 H19 V21 H5 V15 H8 Z" fill="currentColor" fill-opacity=".45"/><path d="M8 7 H16"/>',
    vf_ability_devastating_cannon: '<path d="M8 9 H16 V15 H19 V21 H5 V15 H8 Z" fill="currentColor" fill-opacity=".45"/><path d="M12 2 V6 M6 3 L8 6 M18 3 L16 6"/>',
    vf_ability_versatile_weapons: '<circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity=".45"/><path d="M12 2 V9 M12 15 V22 M2 12 H9 M15 12 H22"/>',
    agplus: '<rect x="3.5" y="3.5" width="17" height="17"/><path d="M12 7.5 V16.5 M7.5 12 H16.5"/>',
    agtrash: '<path d="M4 7 H20 M9 7 V4 H15 V7 M6 7 L7 21 H17 L18 7 M10 11 V17 M14 11 V17"/>',
    agbatch: '<path d="M3 5 L11 12 L3 19 Z" fill="currentColor" fill-opacity=".45"/><path d="M12 5 L20 12 L12 19 Z" fill="currentColor" fill-opacity=".45"/>',
    agundo: '<path d="M9 5 L4 10 L9 15"/><path d="M4 10 H15 A5 5 0 0 1 15 20 H9"/>',
    agstates: '<rect x="3" y="3" width="8" height="8" fill="currentColor" fill-opacity=".4"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8" fill="currentColor" fill-opacity=".4"/>',
    agstop: '<rect x="5" y="5" width="14" height="14" fill="currentColor" fill-opacity=".45"/>',
    agundoall: '<path d="M8 4 L3 9 L8 14"/><path d="M13 4 L8 9 L13 14"/><path d="M8 9 H16 A4.5 4.5 0 0 1 16 18 H10"/>',
    agfaces: '<circle cx="12" cy="8" r="4" fill="currentColor" fill-opacity=".4"/><path d="M4 21 C4 15.5 8 13.5 12 13.5 C16 13.5 20 15.5 20 21 Z"/>',
    energy: '<path d="M13 2 L5 13 H11 L10 22 L19 10 H13 Z" fill="currentColor" fill-opacity=".45"/>',
    abilities: '<path d="M12 2 L22 12 L12 22 L2 12 Z"/><circle cx="12" cy="12" r="3.5" fill="currentColor" fill-opacity=".3"/><path d="M12 6 V8.5 M12 15.5 V18 M6 12 H8.5 M15.5 12 H18"/>',
    ships: '<path d="M12 2 L16 10 L22 15 V18 L15 16 L14 21 H10 L9 16 L2 18 V15 L8 10 Z" fill="currentColor" fill-opacity=".4"/>',
    resources: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><path d="M3 7 L12 12 L21 7 M12 12 V22"/>',
    upgrades: '<path d="M12 3 L19 11 H14.5 V21 H9.5 V11 H5 Z" fill="currentColor" fill-opacity=".45"/><path d="M6 21 H18"/>',
    credits: '<path d="M7 3 H17 L22 12 L17 21 H7 L2 12 Z" fill="currentColor" fill-opacity=".4"/><path d="M12 7 L16 12 L12 17 L8 12 Z" fill="currentColor"/><path d="M7 3 L8.5 6 M17 3 L15.5 6 M7 21 L8.5 18 M17 21 L15.5 18"/>',
    scrap: '<path d="M4 8 L12 4 L20 8 L18 17 L9 20 L5 15 Z" fill="currentColor" fill-opacity=".4"/><path d="M9 10 L15 12 M8 15 L14 14"/>',
    ore: '<path d="M3 17 L7 8 L13 5 L20 10 L21 17 L12 20 Z" fill="currentColor" fill-opacity=".4"/><path d="M7 8 L12 12 L20 10 M12 12 V20"/>',
    crystal: '<path d="M12 2 L19 9 L12 22 L5 9 Z" fill="currentColor" fill-opacity=".4"/><path d="M5 9 H19 M9 9 L12 2 L15 9 L12 22 Z"/>',
    voltex: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4"/><path d="M13 5 L8 13 H12 L11 19 L16 11 H12 Z" fill="currentColor" fill-opacity=".5"/>',
    speed: '<path d="M3 12 H9 M2 8 H8 M2 16 H8"/><path d="M11 5 L21 12 L11 19 L14 12 Z" fill="currentColor" fill-opacity=".45"/>',
    damage: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="currentColor" fill-opacity=".45"/><path d="M12 1.5 V5 M12 19 V22.5 M1.5 12 H5 M19 12 H22.5"/>',
    health: '<path d="M12 21 C5 16 3 12 3 8.5 A4.5 4.5 0 0 1 12 6.5 A4.5 4.5 0 0 1 21 8.5 C21 12 19 16 12 21 Z" fill="currentColor" fill-opacity=".45"/>'
},
    color: { v_bell: '#f2c14e', v_lock: '#f2c14e', v_key: '#f2c14e', v_target: '#ff6a5a', v_bolt: '#f2c14e', v_atom: '#4fb3ff', v_crosshair: '#ff6a5a', v_cart: '#6fe07a', v_scroll: '#f2c14e', v_chat: '#4fb3ff', v_door: '#ff9a3c', v_power: '#ff6a5a', v_info: '#4fb3ff', v_question: '#4fb3ff', v_skull: '#ff6a5a', v_factory: '#ff9a3c', v_home: '#4fb3ff', v_gear: '#4fb3ff', v_box: '#ff9a3c', v_map: '#6fe07a', v_compass: '#6fe07a', v_planet: '#4fb3ff', v_rocket: '#ff9a3c', v_flag: '#ff6a5a', v_trophy: '#f2c14e', v_clock: '#4fb3ff', v_wrench: '#ff9a3c', v_sword: '#ff9a3c', v_navshield: '#4fb3ff', v_coin: '#f2c14e', v_chart: '#6fe07a', v_user: '#4fb3ff', v_users: '#6fe07a', v_book: '#b784ff', v_list: '#4fb3ff', v_grid: '#4fb3ff', v_layout: '#4fb3ff', v_sliders: '#f2c14e', v_eye: '#b784ff', v_navstar: '#f2c14e', v_heart: '#ff6a5a', v_station: '#4fb3ff', v_hangar: '#6fe07a', v_blueprint: '#4fb3ff', v_teleport: '#b784ff', v_keyboard: '#4fb3ff', v_load: '#6fe07a', v_assets: '#b784ff', v_audio: '#b784ff', v_music: '#b784ff', v_menuretry: '#f2c14e', credits: '#ffd24a', scrap: '#b8b0a0', ore: '#c49a4a', crystal: '#6ec8e8', voltex: '#c86ef0', health: '#ff4a6a', speed: '#7ee8a0', damage: '#ff9a3c', weapons: '#ff9a3c', defense: '#4fb3ff', tune: '#f2c14e', agref: '#4fb3ff', aglook: '#b784ff', aglight: '#ffe14a', agbg: '#52e0d0', agfaces: '#6fe07a', agtab: '#4fb3ff', agundoall: '#ff8a6a', agstop: '#ff5a4a', agstates: '#ff7a6e', agcheck: '#6fe07a', agplus: '#6fe07a', agtrash: '#ff8a6a', agbatch: '#f2c14e', agundo: '#4fb3ff', agclose: '#ff6a5a', cog: '#4fb3ff', play: '#f2c14e', star: '#f2c14e', retry: '#f2c14e', shield: '#6ec8e8', armor: '#d6b36a', energy: '#ffe14a', abilities: '#b784ff', ships: '#52e0d0', resources: '#6fe07a', upgrades: '#ff6fae' },
    map: { menuVolker: 'v_users', menuFactions: 'v_users', resCreditsHi: 'credits', resScrapHi: 'scrap', resOreHi: 'ore', resCrystalHi: 'crystal', resVoltexHi: 'voltex', navBell: 'v_bell', navLock: 'v_lock', navKey: 'v_key', navTarget: 'v_target', navBolt: 'v_bolt', navAtom: 'v_atom', navCrosshair: 'v_crosshair', navCart: 'v_cart', hsShop: 'v_cart', navScroll: 'v_scroll', navChat: 'v_chat', navDoor: 'v_door', hsLogout: 'v_door', navPower: 'v_power', navInfo: 'v_info', navQuestion: 'v_question', navSkull: 'v_skull', menuEnemies: 'v_skull', navFactory: 'v_factory', hsCraft: 'v_factory', navHome: 'v_home', menuHome: 'v_home', navGear: 'v_gear', menuSettings: 'v_gear', menuSettingsHd: 'v_gear', navBox: 'v_box', hsCargo: 'v_box', navMap: 'v_map', hsExplore: 'v_map', navExplore32: 'v_map', navExploreHd: 'v_map', navCompass: 'v_compass', hsTravel: 'v_compass', navPlanet: 'v_planet', menuPlanets: 'v_planet', navRocket: 'v_rocket', menuStart: 'v_rocket', menuNewPilotHd: 'v_rocket', navFlag: 'v_flag', navFactions32: 'v_flag', navFactionsHd: 'v_flag', navTrophy: 'v_trophy', menuCreditsHd: 'v_trophy', navClock: 'v_clock', navWrench: 'v_wrench', hsComponents: 'v_wrench', navSword: 'v_sword', navShield: 'v_navshield', navCoin: 'v_coin', navChart: 'v_chart', navUser: 'v_user', menuProfiles: 'v_user', menuProfilesHd: 'v_user', navUsers: 'v_users', menuPeoples: 'v_users', navBook: 'v_book', navList: 'v_list', navMenu32: 'v_list', navMenuHd: 'v_list', navGrid: 'v_grid', navLayout: 'v_layout', navSliders: 'v_sliders', navEye: 'v_eye', navStar: 'v_navstar', hsStar: 'v_navstar', navHeart: 'v_heart', hsStation: 'v_station', navStation32: 'v_station', menuStationHd: 'v_station', hsHangar: 'v_hangar', navHangar32: 'v_hangar', navHangarHd: 'v_hangar', hsBlueprint: 'v_blueprint', hsTeleport: 'v_teleport', hsKeyboard: 'v_keyboard', menuLoadHd: 'v_load', menuAssets: 'v_assets', menuAudio: 'v_audio', menuMusic: 'v_music', menuRetry: 'v_menuretry', agt_portrait: 'agtportrait', agt_backdrop: 'agtbackdrop', agt_faction: 'agtfaction', agt_item: 'agtitem', agt_weapon: 'agtweapon', agt_shot: 'agtshot', agt_galaxy: 'agtgalaxy', agt_ability: 'agtability', agt_mount: 'agtmount', agt_ship: 'agtship', agt_segment: 'agtsegment', agt_enemy: 'agtenemy', agt_planet: 'agtplanet', agt_environment: 'agtenvironment', agt_obstacle: 'agtobstacle', agt_station: 'agtstation', agt_icon: 'agticon', agt_bezel: 'agtbezel', agRender: 'tune', agComfy: 'cog', agPlay: 'play', agStar: 'star', agRetry: 'retry', agRef: 'agref', agLook: 'aglook', agLight: 'aglight', agBg: 'agbg', agFaces: 'agfaces', agTab: 'agtab', agUndoAll: 'agundoall', agStop: 'agstop', agStates: 'agstates', agCheck: 'agcheck', agPlus: 'agplus', agTrash: 'agtrash', agBatch: 'agbatch', agUndo: 'agundo', agClose: 'agclose', resCredits: 'credits', menuCredits: 'credits', resScrap: 'scrap', resOre: 'ore', resCrystal: 'crystal', resVoltex: 'voltex', statHealth: 'health', statSpeed: 'speed', statDamage: 'damage', statWeapon: 'weapons', menuWeapons: 'weapons', statArmor: 'armor', menuDefense: 'defense', statShield: 'shield', statEnergy: 'energy',
        statAbilities: 'abilities', menuAbilities: 'abilities', hsShip: 'ships', menuShips: 'ships', hsStores: 'resources', hsUpgrade: 'upgrades',
        shotLaser: 'vf_shotLaser', shotLaserTwin: 'vf_shotLaserTwin', shotRailgun: 'vf_shotRailgun', shotSpread: 'vf_shotSpread', shotRapid: 'vf_shotRapid', shotPlasma: 'vf_shotPlasma', shotMissile: 'vf_shotMissile', shotIon: 'vf_shotIon', shotWave: 'vf_shotWave', shotBurst: 'vf_shotBurst', shotPierce: 'vf_shotPierce', shotClawBeam: 'vf_shotClawBeam', shotNova: 'vf_shotNova', ability_shield_generator: 'vf_ability_shield_generator', ability_energy_shield: 'vf_ability_energy_shield', ability_adaptive_shield: 'vf_ability_adaptive_shield', ability_shield_regen: 'vf_ability_shield_regen', ability_capacitor_shield: 'vf_ability_capacitor_shield', ability_heavy_armor: 'vf_ability_heavy_armor', ability_massive_armor: 'vf_ability_massive_armor', ability_evasion_boost: 'vf_ability_evasion_boost', ability_agile_maneuver: 'vf_ability_agile_maneuver', ability_high_speed: 'vf_ability_high_speed', ability_rapid_fire: 'vf_ability_rapid_fire', ability_powerful_cannon: 'vf_ability_powerful_cannon', ability_devastating_cannon: 'vf_ability_devastating_cannon', ability_versatile_weapons: 'vf_ability_versatile_weapons' }
};


// Drawings for the sprites that had no vector version yet (galaxies, emblems, further abilities).
Object.assign(window.VF_VECTOR_ICONS.body, {
    vx_galaxyMilkyWay: '<circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity=".4"/><path d="M12 6 C18 5 22 10 20 15 M12 18 C6 19 2 14 4 9 M9 12 C9 5 15 1 20 4 M15 12 C15 19 9 23 4 20"/>',
    vx_galaxyAndromeda: '<ellipse cx="12" cy="12" rx="10" ry="7"/><ellipse cx="12" cy="12" rx="3.5" ry="2.5" fill="currentColor" fill-opacity=".4"/><path d="M6.5 12 C7 7.5 17 7.5 17.5 12"/>',
    vx_galaxyDefault: '<path d="M12 2 L22 12 L12 22 L2 12 Z" fill="currentColor" fill-opacity=".4"/><path d="M12 7 L17 12 L12 17 L7 12 Z"/>',
    vx_factionTerran: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".4"/><path d="M7 12 L12 7.5 L17 12 M7 17 L12 12.5 L17 17"/>',
    vx_factionKronax: '<path d="M2 3 L12 14 L22 3 L19 14 L12 22 L5 14 Z" fill="currentColor" fill-opacity=".4"/>',
    vx_factionVoidborn: '<circle cx="12" cy="12" r="10"/><path d="M12 6 L18 12 L12 18 L6 12 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="12" r="1.5"/>',
    vx_factionPirate: '<path d="M6 10 C4 0 20 0 18 10 L15 13 V15 H9 V13 Z" fill="currentColor" fill-opacity=".4"/><path d="M9 8 L10.5 9.5 M15 8 L13.5 9.5 M4 15 L20 22 M20 15 L4 22"/>',
    vx_factionMachine: '<path d="M10 2 H14 L15 5 L18 4 L20 7 L19 9 L22 10 V14 L19 15 L20 17 L18 20 L15 19 L14 22 H10 L9 19 L6 20 L4 17 L5 15 L2 14 V10 L5 9 L4 7 L6 4 L9 5 Z" fill="currentColor" fill-opacity=".4"/><rect x="9" y="9" width="6" height="6"/>',
    vx_gmWormhole: '<circle cx="12" cy="12" r="10"/><path d="M12 5 C19 5 19 17 12 17 C7.500 17 7.500 9.500 12 9.500 C15 9.500 15 13.500 12.500 13.500"/>',
    vx_resMissing: '<path d="M5 5 L19 19 M19 5 L5 19"/>',
    vx_ability_balanced_combat: '<path d="M12 3 V21 M7 21 H17 M4 7 H20"/><path d="M1.500 14 L4.500 7 L7.500 14 Z M16.500 14 L19.500 7 L22.500 14 Z" fill="currentColor" fill-opacity=".4"/>',
    vx_ability_boss_ai: '<path d="M4 8 L7 3 L12 7 L17 3 L20 8 V18 L16 21 H8 L4 18 Z" fill="currentColor" fill-opacity=".4"/><circle cx="9" cy="13" r="1.5"/><circle cx="15" cy="13" r="1.5"/><path d="M9 17.500 H15"/>',
    vx_ability_player_control: '<circle cx="12" cy="7" r="4" fill="currentColor" fill-opacity=".4"/><path d="M12 11 V17"/><path d="M5 17 H19 L21 21 H3 Z" fill="currentColor" fill-opacity=".4"/>',
    vx_ability_weapon_systems: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5" fill="currentColor" fill-opacity=".4"/><path d="M12 1.500 V8 M12 16 V22.500 M1.500 12 H8 M16 12 H22.500"/>',
    vx_ability_x_charge_shot: '<circle cx="12" cy="9" r="6" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="9" r="2"/><path d="M12 15 V22 M6 17 L8 20 M18 17 L16 20"/>',
    vx_ability_x_overcharge_core: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><path d="M13 6 L9 13 H12 L11 18 L15 11 H12 Z"/>',
    vx_ability_x_charge_shield_sync: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".4"/><path d="M8 10 C10 7 15 7 16 10 M16 7 V10 H13 M16 14 C14 17 9 17 8 14 M8 17 V14 H11"/>',
    vx_ability_x_shield_divert: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".4"/><path d="M8 12 H16 M13 9 L16 12 L13 15"/>',
    vx_ability_x_charge_drive: '<path d="M9 3 H19 L16 10 H20 L10 21 L12 13 H8 Z" fill="currentColor" fill-opacity=".4"/><path d="M2 8 H6 M2 13 H5"/>',
    vx_ability_x_drive_charge_dampen: '<path d="M13 2 L6 12 H11 L10 19 L17 9 H12 Z" fill="currentColor" fill-opacity=".4"/><path d="M4 22 H20"/>',
    vx_ability_x_carapace_armor: '<path d="M12 2 C19 3 21 9 20 14 L12 22 L4 14 C3 9 5 3 12 2 Z" fill="currentColor" fill-opacity=".4"/><path d="M5 8 Q12 12 19 8 M4.500 13 Q12 17 19.500 13"/>',
    vx_ability_x_reflex_shell: '<path d="M12 2.5 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" fill="currentColor" fill-opacity=".4"/><path d="M8 15 L15 8 M10 8 H15 V13"/>',
    vx_ability_x_spike_drive: '<path d="M12 2 L14.500 8 L21 6 L17 12 L21 18 L14.500 16 L12 22 L9.500 16 L3 18 L7 12 L3 6 L9.500 8 Z" fill="currentColor" fill-opacity=".4"/>',
    vx_ability_x_dodge_reflex: '<path d="M12 3 L19 19 L12 15 L5 19 Z" fill="currentColor" fill-opacity=".4"/><path d="M3 8 L6 11 M21 8 L18 11"/>',
    vx_ability_x_dodge_sidestep: '<path d="M12 6 L17 18 L12 15 L7 18 Z" fill="currentColor" fill-opacity=".4"/><path d="M5 9 L2 12 L5 15 M19 9 L22 12 L19 15"/>',
    vx_ability_x_dodge_gyro_roll: '<circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity=".4"/><path d="M4 12 C4 1 20 1 20 12 M17 9 L20 12 L23 9 M20 15 C17 23 7 23 4 15"/>',
    vx_ability_x_dodge_phase_skin: '<path d="M12 2.500 L20 6 V12 C20 17 16 20.500 12 22 Z" fill="currentColor" fill-opacity=".4"/><path d="M9 4 L7 5 M5 7 V10 M5 13 L6 16 M8 18.500 L10 20.500"/>',
    vx_ability_x_dodge_ghost_drive: '<path d="M5 21 V11 C5 0 19 0 19 11 V21 L15.500 18 L12 21 L8.500 18 Z" fill="currentColor" fill-opacity=".4"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/>',
    vx_ability_x_dodge_afterimage: '<path d="M16 4 L22 19 L16 15 L10 19 Z" fill="currentColor" fill-opacity=".4"/><path d="M9 6 L4 18 M5 9 L2 16"/>',
    vx_ability_x_dodge_blink_jets: '<path d="M12 2 L17 13 H7 Z" fill="currentColor" fill-opacity=".4"/><path d="M8 16 V22 M12 16 V20 M16 16 V22"/>',
    vx_ability_x_dodge_predictive: '<path d="M2 12 C7 3.500 17 3.500 22 12 C17 20.500 7 20.500 2 12 Z"/><circle cx="12" cy="12" r="3.5" fill="currentColor" fill-opacity=".4"/><path d="M12 1 V4 M12 20 V23"/>',
    vx_ability_x_dodge_void_slip: '<ellipse cx="12" cy="12" rx="5" ry="10" fill="currentColor" fill-opacity=".4"/><path d="M2 12 H22 M18 8 L22 12 L18 16"/>',
    vx_ability_x_dodge_mirage: '<path d="M7 5 L12 17 L7 14 L2 17 Z" fill="currentColor" fill-opacity=".4"/><path d="M17 7 L22 19 L17 16 L12 19 Z"/>',
    vx_ability_time_freeze: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4"/><path d="M12 6 V12 L16 14 M10 1.500 H14"/>',
    vx_ability_phase_shift: '<rect x="3" y="3" width="12" height="12"/><path d="M9 9 H21 V21 H9 Z" fill="currentColor" fill-opacity=".4"/>',
    vx_ability_blink: '<path d="M17 7 L19 12 L22 14 L17 16 L15 21 L13 16 L10 14 L15 12 Z" fill="currentColor" fill-opacity=".4"/><path d="M3 3 L9 9 M3 11 H7 M11 3 V7"/>',
    vx_ability_decoy: '<path d="M8 5 L14 19 L8 16 L2 19 Z" fill="currentColor" fill-opacity=".4"/><path d="M14 8 L16 5 M17 12 L19 14 M20 16 L22 19 L18 18"/>',
    vx_ability_mirror_burst: '<path d="M12 2 V22"/><path d="M9 6 L2 12 L9 18 Z M15 6 L22 12 L15 18 Z" fill="currentColor" fill-opacity=".4"/>',
    vx_ability_emp_pulse: '<circle cx="12" cy="12" r="2.5" fill="currentColor" fill-opacity=".4"/><path d="M7 7 C4 10 4 14 7 17 M17 7 C20 10 20 14 17 17 M4 4 C0 9 0 15 4 20 M20 4 C24 9 24 15 20 20"/>',
    vx_ability_x_energy_core: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="12" r="4"/>',
    vx_ability_x_energy_core_terran_t1: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M8 17 L12 14 L16 17"/><path d="M12 4.500 V5"/>',
    vx_ability_x_energy_core_terran_t2: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M8 17 L12 14 L16 17"/><path d="M9.500 5 V5.500 M14.500 5 V5.500"/>',
    vx_ability_x_energy_core_kronax_t1: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M7 14 L12 18 L17 14"/><path d="M12 4.500 V5"/>',
    vx_ability_x_energy_core_kronax_t2: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M7 14 L12 18 L17 14"/><path d="M9.500 5 V5.500 M14.500 5 V5.500"/>',
    vx_ability_x_energy_core_voidborn_t1: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M12 14 L15 16.500 L12 19 L9 16.500 Z"/><path d="M12 4.500 V5"/>',
    vx_ability_x_energy_core_voidborn_t2: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M12 14 L15 16.500 L12 19 L9 16.500 Z"/><path d="M9.500 5 V5.500 M14.500 5 V5.500"/>',
    vx_ability_x_energy_core_pirate_t1: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M8 14 L16 19 M16 14 L8 19"/><path d="M12 4.500 V5"/>',
    vx_ability_x_energy_core_pirate_t2: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M8 14 L16 19 M16 14 L8 19"/><path d="M9.500 5 V5.500 M14.500 5 V5.500"/>',
    vx_ability_x_energy_core_machine_t1: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M9 14 H15 V18 H9 Z"/><path d="M12 4.500 V5"/>',
    vx_ability_x_energy_core_machine_t2: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><circle cx="12" cy="10" r="3" fill="currentColor" fill-opacity=".4"/><path d="M9 14 H15 V18 H9 Z"/><path d="M9.500 5 V5.500 M14.500 5 V5.500"/>',
});
Object.assign(window.VF_VECTOR_ICONS.map, {
    galaxyMilkyWay: 'vx_galaxyMilkyWay',
    galaxyAndromeda: 'vx_galaxyAndromeda',
    galaxyDefault: 'vx_galaxyDefault',
    factionTerran: 'vx_factionTerran',
    factionKronax: 'vx_factionKronax',
    factionVoidborn: 'vx_factionVoidborn',
    factionPirate: 'vx_factionPirate',
    factionMachine: 'vx_factionMachine',
    gmWormhole: 'vx_gmWormhole',
    resMissing: 'vx_resMissing',
    ability_balanced_combat: 'vx_ability_balanced_combat',
    ability_boss_ai: 'vx_ability_boss_ai',
    ability_player_control: 'vx_ability_player_control',
    ability_weapon_systems: 'vx_ability_weapon_systems',
    ability_x_charge_shot: 'vx_ability_x_charge_shot',
    ability_x_overcharge_core: 'vx_ability_x_overcharge_core',
    ability_x_charge_shield_sync: 'vx_ability_x_charge_shield_sync',
    ability_x_shield_divert: 'vx_ability_x_shield_divert',
    ability_x_charge_drive: 'vx_ability_x_charge_drive',
    ability_x_drive_charge_dampen: 'vx_ability_x_drive_charge_dampen',
    ability_x_carapace_armor: 'vx_ability_x_carapace_armor',
    ability_x_reflex_shell: 'vx_ability_x_reflex_shell',
    ability_x_spike_drive: 'vx_ability_x_spike_drive',
    ability_x_dodge_reflex: 'vx_ability_x_dodge_reflex',
    ability_x_dodge_sidestep: 'vx_ability_x_dodge_sidestep',
    ability_x_dodge_gyro_roll: 'vx_ability_x_dodge_gyro_roll',
    ability_x_dodge_phase_skin: 'vx_ability_x_dodge_phase_skin',
    ability_x_dodge_ghost_drive: 'vx_ability_x_dodge_ghost_drive',
    ability_x_dodge_afterimage: 'vx_ability_x_dodge_afterimage',
    ability_x_dodge_blink_jets: 'vx_ability_x_dodge_blink_jets',
    ability_x_dodge_predictive: 'vx_ability_x_dodge_predictive',
    ability_x_dodge_void_slip: 'vx_ability_x_dodge_void_slip',
    ability_x_dodge_mirage: 'vx_ability_x_dodge_mirage',
    ability_time_freeze: 'vx_ability_time_freeze',
    ability_phase_shift: 'vx_ability_phase_shift',
    ability_blink: 'vx_ability_blink',
    ability_decoy: 'vx_ability_decoy',
    ability_mirror_burst: 'vx_ability_mirror_burst',
    ability_emp_pulse: 'vx_ability_emp_pulse',
    ability_x_energy_core: 'vx_ability_x_energy_core',
    ability_x_energy_core_terran_t1: 'vx_ability_x_energy_core_terran_t1',
    ability_x_energy_core_terran_t2: 'vx_ability_x_energy_core_terran_t2',
    ability_x_energy_core_kronax_t1: 'vx_ability_x_energy_core_kronax_t1',
    ability_x_energy_core_kronax_t2: 'vx_ability_x_energy_core_kronax_t2',
    ability_x_energy_core_voidborn_t1: 'vx_ability_x_energy_core_voidborn_t1',
    ability_x_energy_core_voidborn_t2: 'vx_ability_x_energy_core_voidborn_t2',
    ability_x_energy_core_pirate_t1: 'vx_ability_x_energy_core_pirate_t1',
    ability_x_energy_core_pirate_t2: 'vx_ability_x_energy_core_pirate_t2',
    ability_x_energy_core_machine_t1: 'vx_ability_x_energy_core_machine_t1',
    ability_x_energy_core_machine_t2: 'vx_ability_x_energy_core_machine_t2',
    factionTerranHi: 'vx_factionTerran',
    factionKronaxHi: 'vx_factionKronax',
    factionVoidbornHi: 'vx_factionVoidborn',
    factionPirateHi: 'vx_factionPirate',
    factionMachineHi: 'vx_factionMachine',
});

/* SHIP DESIGN / SHIPYARD tree: hull areas, their shape skills (dashed outline) and ship classes. */
(() => {
    const area = {
        Nose: 'M12 3 C15 6 18 12 19 20 H5 C6 12 9 6 12 3 Z',
        Core: 'M8 4 H16 L19 8 V16 L16 20 H8 L5 16 V8 Z',
        Wing: 'M9 6 L2 17 V20 L9 17 Z M15 6 L22 17 V20 L15 17 Z',
        Aft: 'M5 4 H19 L17 14 H7 Z'
    };
    const extra = {                                             // fixed details, same for section and shapes
        Nose: '', Core: '<circle cx="12" cy="12" r="2.5"/>', Wing: '<path d="M12 4 V20"/>',
        Aft: '<path d="M9 18 V21 M15 18 V21"/>'
    };
    const hull = {
        ClassStarfighter: 'M12 3 L15 12 L21 17 V20 L14 18 H10 L3 20 V17 L9 12 Z',
        ClassInterceptor: 'M12 2 L14 13 L20 20 L12 17 L4 20 L10 13 Z',
        ClassHeavy: 'M9 3 H15 L17 8 L22 11 V19 H16 L14 21 H10 L8 19 H2 V11 L7 8 Z',
        ClassAssault: 'M10 4 H14 L15 11 H18 V4 L21 7 V19 L15 17 L12 21 L9 17 L3 19 V7 L6 4 V11 H9 Z'
    };
    const body = {}, color = {}, map = {};
    const add = (key, drawing, col) => { body['v_' + key] = drawing; color['v_' + key] = col; map[key] = 'v_' + key; };
    Object.keys(area).forEach((n) => {
        add('sf' + n, '<path d="' + area[n] + '" fill="currentColor" fill-opacity=".4"/>' + extra[n], '#5ee07a');
        add('sfShapes' + n, '<path d="' + area[n] + '" stroke-dasharray="1.5 3.8"/>' +
            '<path d="M12 9 L15 12 L12 15 L9 12 Z" fill="currentColor" fill-opacity=".4"/>', '#5ee07a');
    });
    Object.keys(hull).forEach((n) => add('sf' + n, '<path d="' + hull[n] + '" fill="currentColor" fill-opacity=".4"/>', '#4fa8ff'));
    Object.assign(window.VF_VECTOR_ICONS.body, body);
    Object.assign(window.VF_VECTOR_ICONS.color, color);
    Object.assign(window.VF_VECTOR_ICONS.map, map);
})();

/* Energy cores: one shape per people (battery, blood drop, void ring, scrap gear, chip); MK2 carries a second mark. */
(() => {
    const F = 'fill="currentColor" fill-opacity=".4"';
    const cores = {
        '': '<circle cx="12" cy="12" r="9" ' + F + '/><path d="M13 6 L8 13 H12 L11 18 L16 11 H12 Z"/>',
        _terran_t1: '<path d="M9 2 H15 V5 H18 V22 H6 V5 H9 Z" ' + F + '/><path d="M9 14 H15"/>',
        _terran_t2: '<path d="M9 2 H15 V5 H18 V22 H6 V5 H9 Z" ' + F + '/><path d="M9 11 H15 M9 17 H15"/>',
        _kronax_t1: '<path d="M12 2 C16 9 20 12 20 16 C20 24 4 24 4 16 C4 12 8 9 12 2 Z" ' + F + '/>',
        _kronax_t2: '<path d="M12 2 C16 9 20 12 20 16 C20 24 4 24 4 16 C4 12 8 9 12 2 Z" ' + F + '/><path d="M8 14 L12 19 L16 14"/>',
        _voidborn_t1: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4" ' + F + '/>',
        _voidborn_t2: '<circle cx="12" cy="12" r="10"/><path d="M12 5 L19 12 L12 19 L5 12 Z" ' + F + '/><circle cx="12" cy="12" r="1.5"/>',
        _pirate_t1: '<path d="M10 2 H14 L15 5 L19 5 L19 9 L22 10 V14 L19 15 V19 L15 19 L14 22 H10 L9 19 L5 19 V15 L2 14 V10 L5 9 V5 L9 5 Z" ' + F + '/>',
        _pirate_t2: '<path d="M10 2 H14 L15 5 L19 5 L19 9 L22 10 V14 L19 15 V19 L15 19 L14 22 H10 L9 19 L5 19 V15 L2 14 V10 L5 9 V5 L9 5 Z" ' + F + '/><path d="M9 9 L15 15 M15 9 L9 15"/>',
        _machine_t1: '<path d="M6 6 H18 V18 H6 Z" ' + F + '/><path d="M9 2 V6 M15 2 V6 M9 18 V22 M15 18 V22 M2 9 H6 M2 15 H6 M18 9 H22 M18 15 H22"/>',
        _machine_t2: '<path d="M6 6 H18 V18 H6 Z" ' + F + '/><path d="M9 2 V6 M15 2 V6 M9 18 V22 M15 18 V22 M2 9 H6 M2 15 H6 M18 9 H22 M18 15 H22"/><path d="M10 10 H14 V14 H10 Z"/>'
    };
    Object.keys(cores).forEach((k) => {
        const id = 'vx_ability_x_energy_core' + k;
        window.VF_VECTOR_ICONS.body[id] = cores[k];
        window.VF_VECTOR_ICONS.color[id] = '#ffe14a';
        window.VF_VECTOR_ICONS.map['ability_x_energy_core' + k] = id;
    });
})();

/* One silhouette per ship type (ship headers), in its faction's colour. Key: shipType_<type id>. */
(() => {
    const hulls = {
        player_scrap: ['M10 3 H13 L14 9 L20 13 L19 17 L14 15 V20 H10 V16 L4 18 V14 L10 10 Z', '#c9b37a'],
        player: ['M12 2 L14 9 L21 16 V19 L14 17 L12 21 L10 17 L3 19 V16 L10 9 Z', '#7ec8ff'],
        player_interceptor: ['M12 2 L14 13 L20 20 L12 17 L4 20 L10 13 Z', '#7ec8ff'],
        player_heavy: ['M9 3 H15 L17 8 L22 11 V19 H16 L14 21 H10 L8 19 H2 V11 L7 8 Z', '#7ec8ff'],
        player_assault: ['M10 4 H14 L15 11 H18 V4 L21 7 V19 L15 17 L12 21 L9 17 L3 19 V7 L6 4 V11 H9 Z', '#7ec8ff'],
        player_kronax_raider: ['M3 3 L9 11 L12 5 L15 11 L21 3 L19 17 L14 15 L12 21 L10 15 L5 17 Z', '#ff6a4a'],
        player_kronax_claw: ['M7 2 C2 8 2 16 8 21 L9 15 L12 18 L15 15 L16 21 C22 16 22 8 17 2 L15 10 H9 Z', '#ff6a4a'],
        player_voidborn_phantom: ['M12 2 C15 9 17 14 22 21 C16 17 8 17 2 21 C7 14 9 9 12 2 Z', '#b98cff'],
        player_voidborn_wraith: ['M12 2 L18 9 L22 7 L19 19 L15 14 L12 22 L9 14 L5 19 L2 7 L6 9 Z', '#b98cff'],
        player_pirate_corsair: ['M11 2 L15 10 L22 9 L17 15 L19 21 L12 17 L7 20 L8 14 L2 15 L9 9 Z', '#ffb03a'],
        player_pirate_marauder: ['M8 3 H16 V7 H21 L22 16 L17 17 V21 H13 L12 17 L11 21 H6 L7 16 L2 14 L4 8 H8 Z', '#ffb03a'],
        player_machine_drone: ['M12 3 L19 8 V16 L12 21 L5 16 V8 Z M1 10 H5 V14 H1 Z M19 10 H23 V14 H19 Z', '#6fe0c8'],
        player_machine_sentinel: ['M7 3 H17 V7 H21 V17 H17 V21 H14 V17 H10 V21 H7 V17 H3 V7 H7 Z', '#6fe0c8']
    };
    Object.keys(hulls).forEach((id) => {
        const [d, col] = hulls[id];
        const key = 'v_shipType_' + id;
        window.VF_VECTOR_ICONS.body[key] = '<path d="' + d + '" fill="currentColor" fill-opacity=".4"/>';
        window.VF_VECTOR_ICONS.color[key] = col;
        window.VF_VECTOR_ICONS.map['shipType_' + id] = key;
    });
})();

/* The four pilot profiles of the create wizard. */
Object.assign(window.VF_VECTOR_ICONS.body, {
    vx_kitOffensive: '<path d="M4 4 L17 17 M20 4 L7 17 M14 20 L20 14 M4 14 L10 20 M17 17 L20 20 M7 17 L4 20"/>',
    vx_kitDefensive: '<path d="M12 2 L20 5 V12 C20 17 16.5 20 12 22 C7.5 20 4 17 4 12 V5 Z" fill="currentColor" fill-opacity=".4"/><path d="M8 10 L12 7.5 L16 10 M8 14.5 L12 12 L16 14.5"/>',
    vx_kitTactical: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4"/><path d="M12 12 L18 6 M12 7 A5 5 0 1 0 17 12"/><circle cx="8" cy="15" r="1" fill="currentColor" fill-opacity=".4"/>',
    vx_kitTechnician: '<path d="M15 3 C18 2 20 3 21 4 L17.5 7.5 L18.5 9.5 L21.5 7 C22.5 11 19 14 15 12.5 L7 21 L3 17 L11.5 9 C10 6 12 3 15 3 Z" fill="currentColor" fill-opacity=".4"/>',
});
Object.assign(window.VF_VECTOR_ICONS.map, {
    kitOffensive: 'vx_kitOffensive',
    kitDefensive: 'vx_kitDefensive',
    kitTactical: 'vx_kitTactical',
    kitTechnician: 'vx_kitTechnician',
});


// IconRenderer methods, split from icon-renderer.js.
extendClass(IconRenderer, {
    /**
     * Global category color code — weapon/defense/ability/energy icons use a
     * consistent hue everywhere they appear (loadout chips, hangar, ship
     * editor, ...) instead of all sharing the same neutral theme tint, so a
     * category reads at a glance regardless of which screen shows it.
     */
    getModuleKindColor(kind) {
        const colors = {
            weapon: '#ff6a4a',
            defense: '#4ac8ff',
            ability: '#c08cff',
            energy: '#ffd24a'
        };
        return colors[String(kind || '').toLowerCase()] || null;
    },

    getThemeTint() {
        try {
            if (typeof colorManager !== 'undefined' && colorManager.getCurrentOverlayColor) {
                const c = colorManager.getCurrentOverlayColor();
                if (c && c.charAt(0) === '#') return c;
            }
            const root = getComputedStyle(document.documentElement);
            const props = ['--color-basecolor', '--current-primary', '--color-primary', '--color-text'];
            for (let i = 0; i < props.length; i++) {
                const v = root.getPropertyValue(props[i]).trim();
                if (!v) continue;
                if (v.charAt(0) === '#') return v;
                const probe = document.createElement('div');
                probe.style.color = v;
                probe.style.display = 'none';
                document.body.appendChild(probe);
                const rgb = getComputedStyle(probe).color;
                document.body.removeChild(probe);
                const m = rgb && rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                if (m) {
                    const hex = '#' + [m[1], m[2], m[3]].map((n) => {
                        const h = Number(n).toString(16);
                        return h.length === 1 ? '0' + h : h;
                    }).join('');
                    return hex;
                }
            }
        } catch (e) { /* ignore */ }
        return '#80ff80';
    },

    clearCache() {
        this._cache = {};
        this._colorCache = {};
    },

    escapeAttr(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    /**
     * Human label for icon keys (tooltips / a11y).
     * Optional override via IconLabels[key].
     */
    labelFor(key) {
        const k = String(key || '');
        if (!k) return '';
        if (typeof IconLabels !== 'undefined' && IconLabels && IconLabels[k]) {
            return String(IconLabels[k]);
        }
        let s = k;
        if (s.indexOf('ability_') === 0) s = s.slice(8);
        else if (s.indexOf('shot') === 0 && s.length > 4 && s.charAt(4) === s.charAt(4).toUpperCase()) {
            s = 'SHOT_' + s.slice(4);
        } else if (s.indexOf('stat') === 0 && s.length > 4) s = s.slice(4);
        else if (s.indexOf('menu') === 0 && s.length > 4) s = s.slice(4);
        else if (s.indexOf('hs') === 0 && s.length > 2 && s.charAt(2) === s.charAt(2).toUpperCase()) {
            s = s.slice(2);
        } else if (s.indexOf('res') === 0 && s.length > 3 && s.charAt(3) === s.charAt(3).toUpperCase()) {
            s = s.slice(3);
        } else if (s.indexOf('galaxy') === 0 && s.length > 6) s = s.slice(6);
        else if (s.indexOf('faction') === 0 && s.length > 7) s = s.slice(7);
        s = s
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .toUpperCase();
        return s || k.toUpperCase();
    },

    applyTip(el, key, tipLabel) {
        if (!el) return;
        const label = tipLabel != null ? String(tipLabel) : this.labelFor(key);
        if (!label) return;
        el.setAttribute('data-ui-tip', label);
        el.classList.add('ui-icon-tip');
        if (el.removeAttribute) el.removeAttribute('title');
        if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', label);
    },

    /** Vector replacements for the category pixel icons (game-wide). Off with localStorage vf_vector_icons = '0'. */
    vectorIconUrl(key, size, tint) {
        const V = window.VF_VECTOR_ICONS;
        if (!V) return null;
        try { if (localStorage.getItem('vf_vector_icons') === '0') return null; } catch (e) { /* default on */ }
        const base = String(key || '').replace(/@(?:[24]x|d)$/, '');
        const id = V.map[base];
        if (!id || !V.body[id]) return null;
        // Shot and ability drawings have no own colour: without a fallback they render black.
        const col = tint || V.color[id] || this.getThemeTint();
        const ck = 'vec|' + id + '|' + col;
        if (!this._cache[ck]) {
            const body = V.body[id].replace(/currentColor/g, col);
            // Dark outline underneath (house style for glowing icons), then the coloured shape.
            const dark = V.body[id].replace(/currentColor/g, '#05060a');
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
                `<g stroke="#05060a" stroke-width="4.4">${dark}</g><g stroke="${col}" stroke-width="2.2">${body}</g></svg>`;
            this._cache[ck] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        }
        const cssSize = Math.max(16, Math.round((size || 16) / 16) * 16);
        return { url: this._cache[ck], cssSize: cssSize };
    },

    /** Loaded <img> for a vector icon (canvas use); null until decoded, then redraws are requested. */
    vectorIconImage(key, tint) {
        const vec = this.vectorIconUrl(key, 24, tint);
        if (!vec) return null;
        const cache = this._vecImgs || (this._vecImgs = {});
        let rec = cache[vec.url];
        if (!rec) {
            const img = new Image();
            rec = cache[vec.url] = { img: img, ready: false };
            img.onload = () => {
                rec.ready = true;
                // Canvas HUD icons paint once and cache by signature: ask them to repaint.
                try { if (typeof uiManager !== 'undefined') { uiManager._playerStatIconKey = null; uiManager._playerShipIconKey = null; } } catch (e) { /* ignore */ }
                try { window.dispatchEvent(new Event('vf-vector-icons-ready')); } catch (e) { /* ignore */ }
            };
            img.src = vec.url;
        }
        return rec.ready ? rec.img : null;
    },

    toDataUrl(key, size, tint, contrast, brightness, saturation) {
        const vec = this.vectorIconUrl(key, size, tint);
        if (vec) return vec;
        const raw = contrast === false;
        const ic = raw ? false : (Number.isFinite(Number(contrast)) ? Number(contrast) : this.getIconContrast());
        const ib = raw ? false : (Number.isFinite(Number(brightness)) ? Number(brightness) : this.getIconBrightness());
        const is = raw ? false : (Number.isFinite(Number(saturation)) ? Number(saturation) : this.getIconSaturation());
        key = this.detailKey(key, size);
        const png = this.getPngOverride(key);
        const cssSize = Math.max(1, Math.round(size || 16));
        // Snap to sprite grid (16) then ≥2× backing for HiDPI / fractional DPR
        const grid = 16;
        const logical = Math.max(grid, Math.round(cssSize / grid) * grid);
        let dpr = 1;
        try {
            dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? Number(window.devicePixelRatio) : 1;
        } catch (e) { dpr = 1; }
        if (!Number.isFinite(dpr) || dpr < 1) dpr = 1;
        const scale = Math.max(2, Math.ceil(dpr));
        const canvasSize = logical * scale;
        // Faction emblems + any upscale past the authored grid: SVG-as-<img> often
        // bilinear-filters when stretched (reported as "matschig"), even with
        // image-rendering:pixelated. Bake a nearest-neighbor PNG via canvas instead
        // (drawSprite paints whole cells; imageSmoothingEnabled stays false).
        const isFactionEmblem = /^faction[A-Z]/.test(key.replace(/@[24]x$/, ''));
        const spriteForGate = (!png && !isFactionEmblem) ? this.getSprite(key) : null;
        const spriteDim = (spriteForGate && spriteForGate[0]) ? spriteForGate[0].length : 0;
        const needsNnRaster = isFactionEmblem || (spriteDim > 0 && logical > spriteDim);
        if (!png && !needsNnRaster) {
            // 1:1 procedural sprites: SVG is fine (browser paints crispEdges cells).
            const svgKey = key + '|svg|' + (tint || '') + (raw ? '|raw' : ('|ic' + Math.round(ic) + '|ib' + Math.round(ib) + '|is' + Math.round(is)));
            if (this._cache[svgKey]) return { url: this._cache[svgKey], cssSize: logical };
            if (!spriteForGate) return { url: '', cssSize: logical };
            const svgUrl = this.spriteToSvgUrl(spriteForGate, tint, raw ? false : ic, raw ? false : ib, raw ? false : is);
            this._cache[svgKey] = svgUrl;
            return { url: svgUrl, cssSize: logical };
        }
        const cacheKey = key + '|' + canvasSize + '|' + (tint || '') + (raw ? '|raw' : ('|ic' + Math.round(ic) + '|ib' + Math.round(ib) + '|is' + Math.round(is))) + (png ? '|png' : '') + '|nn2';
        if (this._cache[cacheKey]) return { url: this._cache[cacheKey], cssSize: logical };
        const canvas = document.createElement('canvas');
        canvas.width = canvasSize;
        canvas.height = canvasSize;
        const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: false });
        ctx.imageSmoothingEnabled = false;
        if (ctx.mozImageSmoothingEnabled !== undefined) ctx.mozImageSmoothingEnabled = false;
        if (ctx.webkitImageSmoothingEnabled !== undefined) ctx.webkitImageSmoothingEnabled = false;
        if (ctx.msImageSmoothingEnabled !== undefined) ctx.msImageSmoothingEnabled = false;
        if (png) {
            this.drawPng(ctx, png, 0, 0, canvasSize);
        } else {
            const sprite = this.getSprite(key);
            if (!sprite) return { url: '', cssSize: logical };
            this.drawSprite(ctx, sprite, 0, 0, canvasSize, tint, ic, ib, is);
        }
        const url = canvas.toDataURL('image/png');
        this._cache[cacheKey] = url;
        return { url, cssSize: logical };
    },

    /**
     * CSS size whose real screen pixels are a whole multiple of the 16px
     * sprite grid. At fractional display scaling (e.g. 125%) 32 CSS px are
     * 40 device px = 2.5 per sprite pixel, so pixels alternate 2/3 px wide
     * and look distorted. Snap to 16·k device px instead (k ≥ 1).
     * Global Pixel Size: one sprite texel == gp CSS px (× integer k).
     */
    devicePixelSnap(cssPx) {
        let gp = 0;
        try {
            if (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getGlobalPixelPx) {
                gp = uiAppearanceManager.getGlobalPixelPx() || 0;
            }
        } catch (e) { gp = 0; }
        if (gp > 0) {
            const step = 16 * gp;
            const k = Math.max(1, Math.round((Number(cssPx) || 16) / step));
            return step * k;
        }
        let dpr = 1;
        try { dpr = Number(window.devicePixelRatio) || 1; } catch (e) { dpr = 1; }
        if (!(dpr > 0)) dpr = 1;
        const k = Math.max(1, Math.round((cssPx * dpr) / 16));
        return Math.round((16 * k / dpr) * 1000) / 1000;
    },

    /** Resource icons: fixed resource color (16x16 sprite grid, shown at 16·k px), never theme/faction tinted. */
    resourceIconColor(key) {
        const ids = { menuCredits: 'credits', resCredits: 'credits', resScrap: 'scrap', resOre: 'ore', resCrystal: 'crystal', resVoltex: 'voltex' };
        const id = ids[key];
        if (!id) return null;
        if (id === 'credits') return '#e8c85a';
        try {
            if (typeof economyConfig !== 'undefined' && economyConfig.getResourceColor) return economyConfig.getResourceColor(id);
        } catch (e) { /* ignore */ }
        return null;
    },

    imgHtml(key, size, className, tint, tipLabel) {
        const resTint = this.resourceIconColor(key);
        if (resTint) tint = resTint;
        let jsonTint = null;
        try { if (tint === undefined && typeof IconColors !== 'undefined' && IconColors) jsonTint = IconColors[key] || null; } catch (e) { /* ignore */ }
        if (jsonTint) tint = jsonTint;
        const themed = tint === undefined && !resTint && !jsonTint;
        const resolvedTint = tint === undefined ? this.getThemeTint() : tint;
        // HTML UI icons: nearest-neighbor only — no contrast/brightness/saturation remapping
        const packed = this.toDataUrl(key, size || 16, resolvedTint || null, false, false, false);
        const url = packed && packed.url;
        if (!url) return '';
        const px = this.devicePixelSnap((packed && packed.cssSize) || size || 16);
        const cls = className ? ` class="${className}"` : '';
        const ag = key ? ` data-ag-key="${String(key).replace(/"/g, '')}"` : '';
        const label = tipLabel === false
            ? ''
            : (tipLabel != null ? String(tipLabel) : this.labelFor(key));
        const tipAttr = label ? ` data-ui-tip="${this.escapeAttr(label)}"` : '';
        const alt = this.escapeAttr(label || '');
        // Theme-tinted icons remember how to redraw themselves (see retintThemeIcons).
        const themeAttr = themed ? ` data-ic-theme="${Math.round(size || 16)}" data-ic-tint="${resolvedTint || ''}"` : '';
        const img = `<img${cls}${ag}${themeAttr} src="${url}" width="${px}" height="${px}" alt="${alt}" draggable="false" decoding="sync" style="image-rendering:-moz-crisp-edges;image-rendering:pixelated;image-rendering:crisp-edges;width:${px}px;height:${px}px">`;
        if (!label) return img;
        return `<span class="ui-icon-tip"${tipAttr} role="img" aria-label="${alt}">${img}</span>`;
    },

    /**
     * Theme-tinted <img> icons bake the tint into their src when built. After a faction / palette change the
     * ones already on screen would keep the old colour, so redraw every icon whose tint is out of date.
     */
    retintThemeIcons() {
        const tint = this.getThemeTint();
        document.querySelectorAll('img[data-ic-theme]').forEach((img) => {
            if (img.getAttribute('data-ic-tint') === tint) return;
            const packed = this.toDataUrl(img.getAttribute('data-ag-key'), Number(img.getAttribute('data-ic-theme')) || 16, tint || null, false, false, false);
            if (!packed || !packed.url) return;
            img.src = packed.url;
            img.setAttribute('data-ic-tint', tint || '');
        });
    },

    /** Re-tint icons whenever the document's theme variables / faction attributes change. */
    watchTheme() {
        if (this._themeWatch || typeof MutationObserver === 'undefined') return;
        let queued = false;
        this._themeWatch = new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; try { this.retintThemeIcons(); } catch (e) { /* ignore */ } });
        });
        const opts = { attributes: true, attributeFilter: ['style', 'class', 'data-faction', 'data-vf-faction', 'data-vf-boot-theme'] };
        this._themeWatch.observe(document.documentElement, opts);
        if (document.body) this._themeWatch.observe(document.body, opts);
    },

    drawToCanvas(canvas, key, tint, contrast, brightness, saturation) {
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = 'low';
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const size = Math.min(canvas.width, canvas.height);
        this.drawKey(ctx, key, 0, 0, size, tint, contrast, brightness, saturation);
        this.applyTip(canvas, key);
    },

    /** Icon key + UI tint for a weapon id (weapons share shot sprites, the tint tells them apart). */
    weaponIconInfo(weaponId) {
        let id = String(weaponId || 'laser').toLowerCase().replace(/[\s-]+/g, '_');
        // Display names like "LASER" / "Rapid Fire" → config ids.
        if (id === 'normal') id = 'laser';
        if (id === 'rapidfire' || id === 'rapid_fire') id = 'rapid';
        if (id === 'spreadshot' || id === 'spread_shot') id = 'spread';
        const wcm = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager : null;
        const w = wcm && wcm.getWeapon ? wcm.getWeapon(id) : null;
        const resolved = (w && w.id) || id;
        // TWIN LASER shared the single-laser icon; also for weapon configs saved with that iconKey.
        const key = resolved === 'laser_twin' ? 'shotLaserTwin' : resolved === 'railgun' ? 'shotRailgun' : (w && w.iconKey) || ('shot' + resolved.charAt(0).toUpperCase() + resolved.slice(1).replace(/_([a-z])/g, (_, c) => c.toUpperCase()));
        const tint = wcm && wcm.getWeaponUiColor ? wcm.getWeaponUiColor(resolved) : null;
        const name = String((w && w.name) || resolved).toUpperCase();
        return { key, tint, name, id: resolved };
    },

    /** HTML weapon icon: tinted per weapon and tilted 45° (see .ui-weapon-tilt). */
    weaponImgHtml(weaponId, size, className, tipLabel) {
        const info = this.weaponIconInfo(weaponId);
        const tip = tipLabel === undefined ? info.name : tipLabel;
        return `<span class="ui-weapon-tilt">${this.imgHtml(info.key, size, className, info.tint, tip)}</span>`;
    },

    /** Canvas weapon icon, same look as weaponImgHtml. */
    drawWeapon(ctx, weaponId, x, y, size, tintOverride) {
        const info = this.weaponIconInfo(weaponId);
        const cx = x + size / 2;
        const cy = y + size / 2;
        // Rotated square must fit the box: shrink by 1/√2.
        const inner = Math.max(8, Math.round(size / Math.SQRT2));
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        this.drawKey(ctx, info.key, -inner / 2, -inner / 2, inner, tintOverride || info.tint);
        ctx.restore();
    },

    drawWeaponToCanvas(canvas, weaponId) {
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        this.drawWeapon(ctx, weaponId, 0, 0, Math.min(canvas.width, canvas.height));
        this.applyTip(canvas, this.weaponIconInfo(weaponId).key, this.weaponIconInfo(weaponId).name);
    },
});

// Decode all vector icons up front so canvas HUDs have them on their first paint.
document.addEventListener('DOMContentLoaded', () => {
    try {
        if (typeof iconRenderer === 'undefined' || !iconRenderer.vectorIconImage) return;
        Object.keys(window.VF_VECTOR_ICONS.map).forEach((k) => iconRenderer.vectorIconImage(k, null));
    } catch (e) { /* optional */ }
});
