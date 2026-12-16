// Chart of accounts and sample lines from the Documentary Budget Template
// (Robert Bahar / International Documentary Association, © 2024). Format: see lib/budget/dsl.ts.
export const IDA_CHART = String.raw`
@G atl | ABOVE-THE-LINE | SUBTOTAL ABOVE-THE-LINE (ATL) | atl
@A 1000 | STORY RIGHTS, RESEARCH & PROJECT DEVELOPMENT
S 1000 | STORY & OTHER RIGHTS
L 1010 | Story Rights-Option | | flat | 1 | 0
L 1020 | Story Rights-Purchase | | flat | 1 | 0
L 1090 | Miscellaneous | | allow | 1 | 150
S 1100 | RESEARCH
L 1110 | Books | 1 | allow | 1 | 100
L 1120 | Videos, Screenings | 1 | allow | 1 | 100
L 1130 | Research Meetings | 1 | allow | 1 | 250
L 1140 | Research Consultants (subject-area experts, legal, archive, impact, etc.) | 2 | days | 1 | 500
L 1190 | Misc Research | 1 | allow | 1 | 150
S 1200 | RESEARCH TRAVEL
G | RESEARCH TRIP #1: Dir, Prod travel NYC->Houston for 2 nights
L 1210 | Airfare/Railfare | 2 | R/T | 1 | 340
L 1220 | Add'l Baggage Fees for equipment | 0 | fees | 1 | 50
L 1230 | Hotel/Lodging | 2 | hotel-nights | 2 | 200
L 1240 | Local Transport/Taxis/Car Service/Car Rental/Public Transport | 2 | days | 1 | 100
L 1250 | Meals & Per Diem | 2 | days | 2 | 70
L 1280 | Accessibility for Travel\n(Accessibility requirements could include a flight upgrade for more accessible seating, mobility equipment, car service instead of public transport, wheelchair van/lift, or assistance from a personal assistant, rest days, etc.) | | allow | 1 | 500
L 1290 | Misc Research Travel | 1 | allow | 1 | 150
S 1300 | WRITTEN PROPOSAL, BUDGET/SCHEDULE, OTHER FUNDRAISING COSTS
L 1310 | Written Treatment/Proposal (grant writer) | | allow | 1 | 2500
L 1320 | Fundraising/Pitch Deck | | allow | 1 | 1500
L 1330 | Budget/Schedule | | allow | 1 | 2500
L 1340 | Cashflow | | allow | 1 | 1000
L 1350 | Printed materials, one-sheets, postcards, etc. | 1 | allow | 1 | 250
L 1360 | Fees for attending markets | 1 | fees | 1 | 400
L 1390 | Misc fundraising costs & materials | 1 | allow | 1 | 150
S 1400 | PRODUCTION OF "TEST SHOOTS" OR "SPECIAL SHOOTS" FOR SAMPLE TEASER
N | Only use this section if you are doing special shoots that are only for the fundraising sample teaser. If the material for the sample teaser will come from your early footage and not from special shoots, budget for that as normal, below in the main production section.
L 1401 | Director/Writer/Co-Producer | | flat | 1 | 2000
L 1402 | Producer/Writer | | flat | 1 | 2000
Lf 1404 | Director of Photography | | days | 1 | 900
Lf 1405 | Sound | | days | 1 | 700
Lf 1409 | Production Assistants | | days | 1 | 200
L 1420 | Talent | | allow | 1 | 0
L 1430 | Camera/Lighting/Grip Equipment Rental | | days | 1 | 600
L 1431 | Sound Equipment Rental | | days | 1 | 350
L 1432 | Other Production Expenses | | days | 1 | 1000
L 1440 | Insurance | | allow | 1 | 2000
L 1450 | Office & Admin | | allow | 1 | 500
L 1480 | Accessibility for Test/Special Shoots\n(Accessibility requirements can vary. See 5380 and 5880 for details) | | allow | 1 |
L 1490 | Miscellaneous | | allow | 1 | 150
L 1498 | Union and Guild Fees | | % | 1 | 0
F 1499 | Personnel Taxes (FICA, Medicare, Workers Comp, FUTA, NYS SUTA+RS, Payroll) | FRINGE
S 1500 | EDITING & POST-PRODUCTION FOR SAMPLE TEASER
L 1510 | Editor (contractor) | 1 | weeks | 1 | 3000
Lf 1520 | Assistant Editor | 0.6 | weeks | 1 | 1500
L 1530 | Edit Room Rental + Editorial Expenses | 1 | weeks | 1 | 500
L 1540 | Online/Conform/Color/Graphics (none, finished on edit system) | 0 | allow | 1 | 0
L 1541 | Music (none, composers offered previous tracks) | 0 | allow | 1 | 0
L 1542 | Sound Edit/Mix (none, finished on edit system) | 0 | allow | 1 | 0
L 1543 | Closed Captioning (CC) (temp burn-in subs from edit system) | 0 | minute | 1 | 15
L 1544 | Audio Description Services (temp track from edit team) | 0 | minute | 1 | 45
L 1545 | Transcript (including all audible and visual elements) (In-house) | | cuts | 1 | 150
L 1580 | Accessibility for Editing/Post for Sample Teaser | | allow | 1 |
L 1590 | Miscellaneous | 1 | allow | 1 | 150
F 1599 | Personnel Taxes (FICA, Medicare, Workers Comp, FUTA, NYS SUTA+RS, Payroll) | FRINGE
S 1600 | FUNDRAISING TRAVEL
G | FUNDRAISING TRIP #1: Producer travel NYC -> LA for meetings/pitch
L 1610 | Airfare/Railfare | 1 | R/T | 1 | 400
L 1620 | Add'l Baggage Fees for equipment | 0 | fees | 1 | 50
L 1630 | Hotel/Lodging | 2 | hotel-nights | 1 | 250
L 1640 | Local Transport/Taxis/Car Service/Car Rental/Public Transport | 2 | days | 1 | 100
L 1650 | Meals & Per Diem | 2 | days | 1 | 70
L 1680 | Accessibility for Travel (see 1280 for details) | | allow | 1 | 500
L 1690 | Misc Fundraising Travel | 1 | allow | 1 | 150

@A 2000 | PRODUCING STAFF
S 2000 | DIRECTORS, PRODUCERS, WRITERS
L 2010 | Director/Writer/DOP/Co-Producer\n(approx. $60k/yr or $5k/month for 24 mos.) (contractor) | 1 | allow | 1 | 120000
L 2020 | Producer/Writer/Sound\n(approx. $60k/yr or $5k/month for 24 mos.) (contractor) | 1 | allow | 1 | 120000
L 2030 | Executive Producer | | flat | 1 | 0
L 2040 | Co-Producer | | flat | 1 | 0
Lf 2050 | Associate Producer | | week | 1 | 1500
L 2060 | Writer | | flat | 1 | 0
L 2080 | Accessibility for Directors, Producers, Writers\n(Accessibility requirements will vary and could include an ASL interpreter, note-taker, assistance from a personal assistant, more time or rest time during shoots, rest space, quiet space, interpreter rest space, service animal rest space, mobility equipment, screenreaders, accessible toilets, etc.) | 1 | allow | 1 | 5000
L 2098 | Union and Guild Fees | | payroll | 1 | 0
F 2099 | Personnel Taxes (FICA, Medicare, Workers Comp, FUTA, NYS SUTA+RS, Payroll) | FRINGE

@A 3000 | TALENT
S 3000 | TALENT
Lf 3010 | Actors (i.e. on screen re-creations) | | days | 1 | 783
Lf 3020 | Voice Actors | | hours | 1 | 100
Lf 3030 | Narrator | | days | 1 | 783
L 3040 | Casting Director | | flat | 1 | 0
L 3050 | Voice Actor Contractor Fee (coordinate 3-8 voice actors, 4hr session) | | flat | 1 | 600
L 3080 | Accessibility for Talent (see 2080 for details) | 0 | allow | 1 | 0
F 3097 | Talent Agency Fees | 10%
F 3098 | Union & Guild Fees (SAG P&H) | 21%
F 3099 | Personnel Taxes (FICA, Medicare, Workers Comp, FUTA, NYS SUTA+RS, Payroll) | FRINGE

@G prod | PRODUCTION | PRODUCTION TOTAL | btl
@A 4000 | PRODUCTION STAFF
Lf 4010 | Line Producer (half-time) | | weeks | 1 | 2500
Lf 4012 | Unit Production Manager | PM_WEEKS | weeks | 0.6 | 1600
Lf 4015 | Production Coordinator | | weeks | 1 | 1200
Lf 4020 | Post Production Supervisor | | weeks | 1 | 2000
Lf 4025 | Post Production Coordinator | | weeks | 1 | 1200
G 4030 | Accessibility Coordinator/ Production Access Coordinator
Lf | Pre-Production | 5 | days | 1 | 450
Lf | Production | 3 | days | 1 | 450
Lf | Post-Production | 4 | days | 1 | 450
Lf 4040 | Production Accountant (see 9300 Professional Services) | 0 | days | 1 | 250
Lf 4050 | Story/Investigative Researcher | 0 | weeks | 1 | 1400
Lf 4060 | Archival Producer | | weeks | 1 | 2100
Lf 4065 | Archival Researcher (part-time 2dys/wk) | ARCHIVAL_WEEKS | weeks | 0.4 | 1700
Lf 4070 | Office Production Assistant (PA1) | PA_WEEKS | weeks | 0.6 | 800
L 4080 | Accessibility for Production Staff (see 2080 for details) | 1 | allow | 1 | 5000
L 4098 | Union & Guild Fees | | allow | 1 | 0
F 4099 | Personnel Taxes (FICA, Medicare, Workers Comp, FUTA, NYS SUTA+RS, Payroll) | FRINGE

@A 4100 | PRODUCTION CREW (10hrs/shoot day)
G 4110 | Director of Photography
Lf | Prep | 1 | days | 1 | 900
Lf | Location Scout | 2 | days | 1 | 900
Lf | Camera Test | 1 | days | 1 | 900
Lf | Interviews | SHOOTINTW_DAYS | days | 1 | 900
Lf | Visuals/Verite (Director/DOP will shoot) | SHOOTVIS_DAYS | days | 1 | 0
Lf | Aerials/Drone (DP supervise Drone/Aerials listed under 5060) | 0 | days | 1 | 900
Lf | Color Grading | 1 | days | 1 | 900
Lf 4112 | "B" Camera Operator | BCAM_DAYS | days | 1 | 800
Lf 4113 | Steadicam Operator | | days | 1 | 0
Lf 4114 | Unit Still Photographer | 2 | days | 1 | 650
G 4115 | Assistant Camera/Focus Puller
Lf | Equipment Check-Out | 4 | days | 1 | 650
Lf | Camera Test | 1 | days | 1 | 650
Lf | Interviews | SHOOTINTW_DAYS | days | 1 | 650
Lf | Visuals/Verite | | days | 1 | 650
Lf 4117 | Digital Image Technician (DIT) | | days | 1 | 750
G 4118 | Data Wrangler
Lf | Camera Test | 1 | days | 1 | 550
Lf | Interviews | SHOOTINTW_DAYS | days | 1 | 550
Lf | Visuals/Verite | SHOOTVIS_DAYS | days | 1/3 | 550
G 4120 | Gaffer
Lf | Prep/Equipment Check-Out | 0 | days | 1 | 750
Lf | Camera Test | 1 | days | 1 | 750
Lf | Interviews | SHOOTINTW_DAYS | days | 1 | 750
Lf | Visuals/Verite | | days | 1 | 750
G 4122 | Electrician/Swing
Lf | Prep/Equipment Check-Out | 4 | days | 1 | 450
Lf | Camera Test | 1 | days | 1 | 450
Lf | Interviews | SHOOTINTW_DAYS | days | 1 | 450
Lf | Visuals/Verite | | days | 1 | 450
Lf 4123 | Key Grip | | days | 1 | 450
Lf 4125 | Dolly Grip | | days | 1 | 700
G 4130 | Sound Recordist
Lf | Camera Test | 1 | days | 1 | 750
Lf | Interviews | SOUND_DAYS | days | 1 | 750
Lf | Visuals/Verite (Producer/Sound will do sound) | SHOOTVIS_DAYS | days | 1 | 0
Lf 4140 | Art Director | | days | 1 | 750
G 4150 | Hair/Makeup/Wardrobe Stylist w/kit
Lf | Interviews | SHOOTINTW_DAYS | days | 1 | 400
G 4160 | Set Production Assistants
Lf | Set Production Assistant #1 (Office Assistant from 4070 will be Set PA1) | | weeks | 1 |
Lf | Set Production Assistant #2 (On-Set) | SHOOTINTW_DAYS | days | 1 | 200
Lf 4170 | Security Guards | | days | 1 | 320
L 4180 | Accessibility for Production Crew (see 2080 for details) | 1 | allow | 1 | 5000
L 4198 | Union & Guild Fees | | allow | 1 | 0
F 4199 | Personnel Taxes (FICA, Medicare, Workers Comp, FUTA, NYS SUTA+RS, Payroll) | FRINGE

@A 4200 | EDITORIAL STAFF
G 4210 | Editor (independent contractor)
L | Prep/consult during shoot | 0.2 | week | 1 | 3300
L | Edit period (per ADE guideline 1 month per 10 min screen time) | EDIT_WEEKS | weeks | 1 | 3300
L | Post sound, online, color correction | 0.2 | weeks | 1 | 3300
L | Re-cut one-hour TV version | 0 | weeks | 1 | 3300
L 4220 | Consulting Editors | | days | 1 | 1000
G 4230 | Assistant Editor
Lf | Setup edit room & system | 1 | weeks | 1 | 1700
Lf | Log/capture/ingest all footage during shoot | 15 | weeks | 1 | 1700
Lf | Edit period | EDIT_WEEKS | weeks | 1 | 1700
Lf | Wrap edit/prep post | 4 | weeks | 1 | 1700
Lf | Post sound, online, color correction (half-time) | 12 | weeks | 0.5 | 1700
L 4280 | Accessibility for Editorial Staff (see 2080 for details) | 1 | allow | 1 | 5000
L 4298 | Union & Guild Fees | 0 | allow | 1 | 0
F 4299 | Personnel Taxes (FICA, Medicare, Workers Comp, FUTA, NYS SUTA+RS, Payroll) | FRINGE

@A 4300 | CONSULTANTS
L 4310 | Honoraria for subject-area experts/consultants | | day | 1 | 500
L 4320 | Honoraria for advisory board members (approx. 3 dys total per person @ $500/dy) | | flat | 3 | 500
L 4330 | Trauma-informed mental health and wellness support for film team | | day | 1 | 450
L 4340 | Trauma-informed mental health and wellness support for participants (incl. on-set) | | day | 1 | 450
L 4350 | Participant care/compensation\n(Check funder/distributor policies and current industry standards before budgeting these items. Could include per diem, location fees, materials fees, reimbursement for missed wages, childcare, mental health support, and/or direct compensation) | | day | 1 |
L 4380 | Accessibility for Consultants (see 2080 for details) | | allow | 1 |

@A 5000 | CAMERA
G 5010 | Camera Package Rentals
G | MAIN PACKAGE (all days)
L | SONY FX9 CAMERA PACKAGE: Sony FX9 XDCAM Full Frame Camera, camera cage, base plate, 240GB XQD cards, XQD card reader, BP-U 98Wh batteries, BP-U dual-bay battery charger, Pelican case, support backpack, cables, accessories\nNote: rental at $350/day for all shoot days would exceed the purchase price, so rental from the production company is capped at 75% of the purchase price. | 1 | allow | 0.75 | 18686
L | TAMRON LENS PACKAGE: 20-40mm f/2.8, 35-150mm f/2-2.8, 150-500mm f/5-6.7 (capped at 75% of purchase price) | 1 | allow | 0.75 | 3700
L | CAMERA SUPPORT PACKAGE: Heavy Duty Tripod, Shoulder Rig (capped at 75% of purchase price) | 1 | allow | 0.75 | 2500
L | ADDITIONAL RENTALS (interview days)\nAngenieux EZ-1 30 to 90mm Cinema Lens; external monitors, clip-on matte box, filters, follow focus, rods, plates, etc. | SHOOTINTW_DAYS | days | 1 | 450
N | ADDITIONAL SPECIALTY RENTALS: specialty cameras, dollys and sliders, Steadicam package, car mount
L 5020 | Camera purchases | | allow | 1 |
L 5030 | Camera expendables | 1 | allow | 1 | 500
L 5040 | DIT/Data Station rentals | | allow | 1 |
G 5050 | DIT/Data Station purchases
L | M3 Max MBPro 16" Laptop (buy/sell at end of production) | 1 | allow | 0.5 | 3500
L | UPS Uninterruptible Power Supply (buy/sell at end of production) | 1 | allow | 0.5 | 75
L | Pelican cases (buy/sell at end of production) | 2 | cases | 0.5 | 300
L | Software (Silverstack, Offshoot etc.) | 1 | year | 1 | 500
N | (field drives listed below in 5700)
L 5060 | Drone/aerial photography | | days | 1 | 1500
L 5080 | Accessibility incl. additional monitors or cameras, wheelchair mounts, etc. | | allow | 1 |
L 5090 | Miscellaneous | 1 | allow | 1 | 150

@A 5100 | SOUND
G 5110 | Sound kit/equipment rentals
L | Sound recordist kit rental for interview days | SHOOTINTW_DAYS | days | 1 | 250
L | Sound in-house kit (Prod does sound on verite/visuals days) | SHOOTVIS_DAYS | days | 1 | 60
L 5120 | Sound kit/equipment purchases | 0 | allow | 1 | 0
L 5130 | Sound expendables incl. batteries | SHOOTINTW_DAYS+SHOOTVIS_DAYS | days | 1 | 7
L 5140 | Comtek monitoring system | | days | 1 |
L 5150 | Walkie-talkies | | days | 1 |
L 5180 | Accessibility incl. additional monitor feeds, bespoke receivers, etc. | | allow | 1 |
L 5190 | Miscellaneous | 1 | allow | 1 | 150

@A 5200 | LIGHTING & GRIP
G 5210 | Lighting & grip package rental
L | Lighting & grip package rental for stylized interviews | SHOOTINTW_DAYS | days | 1 | 400
L | Lighting & grip in-house kit for verite/visuals | SHOOTVIS_DAYS | days | 1 | 35
L 5220 | Lighting & grip purchases | 0 | allow | 1 |
L 5230 | Lighting & grip expendables | 1 | allow | 1 | 500
L 5240 | Generator Rental | | days | 1 |
L 5290 | Miscellaneous | 1 | allow | 1 | 150

@A 5300 | STUDIO FACILITIES
L 5310 | Studio rentals | | days | 1 | 0
L 5320 | Studio utilities | | allow | 1 | 0
L 5380 | Accessibility for studio facilities\n(Accessibility requirements will vary and could include additional lighting, floor markings, ramps, rest space, quiet space, interpreter rest space, service animal rest space, bell/light or traffic light system for "All quiet on set", mobility equipment, accessible toilets, etc.) | | allow | 1 | 1000
L 5390 | Miscellaneous | | allow | 1 | 150

@A 5400 | SET DRESSING
L 5410 | Set dressing rentals | | allow | 1 | 0
L 5420 | Set dressing purchases | | allow | 1 | 0
L 5430 | Set dressing expendables | | allow | 1 | 0
L 5490 | Miscellaneous | | allow | 1 | 150

@A 5500 | WARDROBE
L 5510 | Wardrobe rentals | | allow | 1 | 0
L 5520 | Wardrobe purchases | | allow | 1 | 0
L 5530 | Wardrobe expendables | | allow | 1 | 0
L 5590 | Miscellaneous | | allow | 1 | 150

@A 5600 | MAKEUP & HAIR
L 5610 | Makeup rentals (kit rental from M/U artist) | SHOOTINTW_DAYS | days | 1 | 75
L 5620 | Makeup purchases | 1 | allow | 1 | 100
L 5630 | Makeup expendables | | allow | 1 | 100
L 5690 | Miscellaneous | 1 | allow | 1 | 150

@A 5700 | PRODUCTION FILM & LAB
N | Data storage calculation:\nVisuals/vérité: 53 dys*120min/approx. 256 GB per day = 106 hours camera footage (13.5TB)\nInterviews: 10 dys*240min/approx. 512GB = 40 hours camera footage (5TB)\nTotal: 18.5 TB total plus 25% buffer -> Spec minimum 24TB of camera original storage
L 5710 | Field Drives - SanDisk Pro SSD (2 sets) | 6 | 4 TB drives | 2 | 400
L 5720 | RAID 4 Master Drive - camera original storage (G-Raid Shuttle 24TB) | 1 | drives | 1 | 1900
G 5730 | LTO Backup of all master media
L | LTO-8 backup | 24 | TB | 1 | 40
L | LTO Tape Cartridges (1 per month) | 12 | tapes | 1 | 95
L 5790 | Miscellaneous | 1 | allow | 1 | 150

@A 5800 | LOCATION EXPENSES
G 5810 | Crew Meals
L | Interview Days (Dir, Prod, DP, AC, DW, Gf, Snd, PM, PA) | SHOOTINTW_DAYS | meals | 9 | 17
L | Verite/Visuals Days (Dir, Prod, PA) | SHOOTVIS_DAYS | meals | 3 | 17
L | Allowance for 2nd Meal on Long Days | | allow | 1 | 0
G 5820 | Snacks/Craft Service
L | Interview Days (Dir, Prod, DP, AC, DW, Gf, Snd, PM, PA) | SHOOTINTW_DAYS | days | 1 | 60
L | Verite/Visuals Days (Dir, Prod, PA) | SHOOTVIS_DAYS | days | 1 | 20
L 5850 | First Aid Supplies | 1 | allow | 1 | 100
L 5860 | Location Fees, Permits, Parking, Gratuities | 1 | allow | 1 | 1000
L 5880 | Accessibility for locations\n(Accessibility requirements will vary and could include additional lighting, floor markings, ramps, rest space, quiet space, interpreter rest space, service animal rest space, bell/light system or traffic light system for "All quiet on set", mobility equipment, accessible toilets, accessible dining location and table height, etc.) | 1 | allow | 1 | 1000
L 5885 | Loss, Damage & Repair | 1 | allow | 1 | 1000
L 5890 | Miscellaneous | 1 | allow | 1 | 150

@A 5900 | LOCATION TRANSPORTATION
G 5910 | Vehicle rentals
L | Cargo van - w/high roof+shelving (needed for interview weeks only) | 4 | weeks | 1 | 1100
L | Wheelchair van - w/additional portable wheelchair ramp | 4 | weeks | 1 | 950
L | People mover - minivan (7-9 passengers) or van (15 passengers) | | weeks | 1 | 800
L | Car rentals | | weeks | 1 | 0
L 5920 | Vehicle purchases | | allow | 1 | 0
L 5930 | Gas & Oil | 4 | weeks | 1 | 300
L 5940 | Road Permits, Tolls, Parking | 4 | weeks | 1 | 150
L 5950 | Local transportation/Taxis/Car Service/Public Transport | | days | 1 |
L 5960 | Mileage expense for self-drive vehicles (based on 2024 IRS mileage rate) | 1500 | miles | 1 | 0.67
L 5980 | Accessibility for Transportation\n(Accessibility requirements will vary and could include vehicle accessories, adaptations or modification.) | 1 | allow | 1 | 500
L 5990 | Miscellaneous | | allow | 1 | 150

@A 6000 | PRODUCTION TRAVEL
G | SHOOT TRIP #1: Dir, Prod, DP travel to NYC->Houston for 2 nights
L 6010 | Airfare/Railfare | 3 | R/T | 1 | 340
L 6020 | Add'l baggage fees for equipment | 2 | fees | 1 | 50
L 6030 | Hotel/Lodging | 2 | hotel-nights | 3 | 300
L 6040 | Local Transport/Taxis/Car Service/Car Rental/Public Transport | 2 | days | 1 | 100
L 6050 | Meals & Per Diem | 2 | days | 3 | 70
L 6080 | Accessibility for Travel (see 1280 for details) | | allow | 1 | 500
L 6090 | Misc Travel | 1 | allow | 1 | 150
G | SHOOT TRIP #2: Dir, Prod, DP travel to NYC->LA for 2 nights
L 6010 | Airfare/Railfare | 3 | R/T | 1 | 400
L 6020 | Add'l baggage fees for equipment | 2 | fees | 1 | 50
L 6030 | Hotel/Lodging | 2 | hotel-nights | 3 | 300
L 6040 | Local Transport/Taxis/Car Service/Car Rental/Public Transport | 2 | days | 1 | 100
L 6050 | Meals & Per Diem | 2 | days | 3 | 70
L 6080 | Accessibility for Travel (see 1280 for details) | | allow | 1 | 500
L 6090 | Misc Travel | 1 | allow | 1 | 150

@G post | POST-PRODUCTION | POST-PRODUCTION TOTAL | btl
@A 7000 | EDITORIAL EQUIPMENT, FACILITY & SUPPLIES
G 7010 | Editing Equipment Rentals
L | EDITOR AVID SYSTEM\nMac Studio M2 Ultra, dual 27" 5K displays, playback monitor, Blackmagic Ultrastudio 4K mini, audio interface, JBL 305P monitors, headphones, UPS, cables & accessories\nNote: rental at $400/week for all edit weeks would exceed the purchase price, so rental from the production company is capped at 75% of the purchase price. | 1 | allow | 0.75 | 10697
L | ASSISTANT EDITOR AVID SYSTEM\nMac Studio M2 Ultra, dual 27" 5K displays, audio interface, JBL 305P monitors, headphones, UPS, cables & accessories (capped at 75% of purchase price) | 1 | allow | 0.75 | 8697
G 7020 | Editing Equipment Purchases
L | Editor System - Avid Media Composer Ultimate Software License | 1 | year | 1 | 540
L | AE System - Avid Media Composer Ultimate Software License | 2 | years | 1 | 540
L | Other purchases | 1 | allow | 1 | 500
G 7025 | Edit Storage
L | Primary storage (G-RAID Shuttle 4 80TB formatted as RAID 5 for 60TB capacity) | 1 | allow | 1 | 3300
L | Backup storage (G-RAID Shuttle 4 80TB formatted as RAID 5 for 60TB capacity) | 1 | allow | 1 | 3300
L 7026 | LTO/offsite backup/archiving | 40 | TB | 1 | 80
L 7030 | Cloud Services (e.g. Vimeo Pro, Frame.io, PostLab, etc.) | (EDIT_WEEKS+FINISH_WEEKS)/4.33 | months | 1 | 200
L 7035 | Technical support | 1 | allow | 1 | 500
L 7040 | Edit room rental (see 9070 Production Office rental)\n(Fully accessible edit room incl. parking, offices, bathrooms, etc. See 7080.) | | weeks | 2 | 500
L 7041 | High Speed Internet (see 9073 Production Office) | | months | 1 | 80
L 7042 | Edit parking (see 9071 Production Office) | | weeks | 3 | 40
G 7050 | Transcription, Translation & Temp Subtitles/Captions for Cuts & Working Materials
L | 90-min training for in-house team re: logging, transcripts, image description, temp subtitles, captions, audio description, QC | 1 | allow | 1 | 250
L | Interview Transcriptions (edit software transcribe+PA1 in-house revise) | | days | 1 |
L | Logging verite footage (PA1 in-house) | | allow | 1 |
L | Temp subtitles for rough cuts (temp burn-in from edit system) | | minute | 1 | 12
L | Temp Closed Captioning (CC) (temp burn-in from edit system) | | minute | 1 | 15
L | Audio Description Services (temp track from edit team) | | minute | 1 | 45
L | Transcript (including all audible and visual elements) Cuts 1-4, (PA1 in-house) | | cuts | 1 | 300
L 7060 | Edit office supplies | (EDIT_WEEKS+FINISH_WEEKS)/4.33 | months | 1 | 80
L 7065 | Edit meals & craft service (Working Meals/Deadlines) | EDIT_WEEKS/4.33 | months | 1 | 100
L 7070 | Local Transport (Taxis/Car Service/Car Rental/Mileage/Public Transport) | (EDIT_WEEKS+FINISH_WEEKS)/4.33 | months | 1 | 150
L 7080 | Accessibility for editing\n(Accessibility requirements will vary and could include a fully wheelchair-accessible edit location, modified desks and/or chairs, screenreaders, accessible toilets, additional lighting, floor markings, rest space, quiet space, interpreter rest space, service animal rest space, etc.) | | allow | 1 | 0
L 7090 | Miscellaneous | 1 | allow | 1 | 150

@A 7100 | FORMAT CONVERSIONS
L 7110 | Archival Material Ingest | 1 | TB | 1 | 150
L 7120 | Upconversions to 4K / Create file-based media from archival | 1 | allow | 1 | 500
L 7190 | Misc. format conversions | 1 | allow | 1 | 150

@A 7200 | GRAPHICS, TITLES & EFFECTS
L 7210 | Main title design | 1 | flat | 1 | 4000
L 7220 | End Credits | 1 | flat | 1 | 1000
L 7230 | Lower thirds & Locators (AE will do in-house) | | allow | 1 | 0
L 7240 | Motion Graphics | 0 | hours | 1 | 250
L 7250 | Motion Control/Photo Animation | 0 | hours | 1 | 250
L 7290 | Miscellaneous | 1 | allow | 1 | 150

@A 7300 | VISUAL EFFECTS (VFX)
L 7310 | Archival footage restoration | 4 | hours | 1 | 250
L 7320 | VFX-Boom removal, blurs, anonymization etc. | 4 | hours | 1 | 250

@A 7400 | ONLINE EDIT & COLOR CORRECTION
L 7410 | Digital 4K Online/Conform | 4 | days | 1 | 1000
L 7420 | Color Grading | 5 | days | 1 | 1400
L 7430 | Trim pass (e.g. HDR to SDR) | | hours | 1 | 250
L 7490 | Miscellaneous | 1 | allow | 1 | 150

@A 7500 | POST SOUND
L 7510 | Sound design, edit, mix, layback (combined pkg 6-8 weeks edit, 10 day final mix) | 1 | flat | 1 | 30000
L 7520 | Voiceover/ADR/Loop Group Recording | 5 | hours | 1 | 250
L 7530 | Versioning/Additional Deliverables | | allow | 1 | 5000
L 7580 | Dolby License | | allow | 1 | 0
L 7590 | Miscellaneous | 1 | allow | 1 | 150

@A 7600 | OUTPUT & DELIVERABLES
L 7610 | Servicing elements QT burn-in for subs, sound, checks | 1 | allow | 1 | 500
L 7620 | ProRes 422 HQ 4K texted color corrected master | 1 | allow | 1 | 400
L 7621 | ProRes 422 HQ 4K textless color corrected master | 1 | allow | 1 | 400
L 7630 | IMF 4K Texted Streaming Master - incl. creation/QC/delivery | 1 | allow | 1 | 1500
L 7640 | IMF 4K Textless Streaming Master - incl. creation/QC/delivery | 1 | allow | 1 | 1500
L 7641 | IMF 4K Supplemental ("Fixes") Streaming Master - incl. creation/QC/delivery | 1 | allow | 1 | 750
L 7650 | DCP Theatrical Master - Color Correction P3 | 1 | allow | 1 | 800
L 7660 | DCP Theatrical Master (w/Open Captions for Accessibility) | 1 | DCP | 1 | 2000
L 7670 | DCP Copies (Festival, theatrical) | 2 | DCP | 1 | 200
L 7680 | International deliverables @ 25FPS and 29.97FPS | | allow | 1 | 2000
L 7685 | BluRay & DVD authoring & copies | | allow | 1 | 1000
L 7687 | Backup & Archiving of Post Projects | 1 | allow | 1 | 500
L 7690 | Miscellaneous Deliverables | 1 | allow | 1 | 150

@A 7700 | ARCHIVAL FOOTAGE & STILLS
L 7710 | Research & Preview fees | 1 | allow | 1 | 2000
L 7720 | Footage licenses\n(Rights: All Media, Worldwide, in Perpetuity incl. Theatrical and Promotional Use) | 180 | seconds | 1 | 45
L 7730 | Stills licenses\n(Rights: All Media, Worldwide, in Perpetuity incl. Theatrical and Promotional Use) | 4 | stills | 1 | 200
L 7740 | Footage transfer costs | 1 | allow | 1 | 400
L 7750 | Stills scanning/transfer costs | | allow | 1 | 400
L 7760 | Shipping | | allow | 1 | 200
L 7790 | Miscellaneous | 1 | allow | 1 | 150

@A 7800 | MUSIC/COMPOSER
L 7810 | Composer (all-in package includes musicians, score, and recording session) | 1 | flat | 1 | 30000
L 7820 | Music Supervision (for licensing songs) | | songs | 1 | 500
L 7830 | Music rights for licensed songs - Sync rights | | songs | 1 | 3000
L 7840 | Music rights for licensed songs - Master rights | | songs | 1 | 3000
L 7850 | Temp music purchases | | allow | 1 | 250
L 7898 | Union and Guild Fees | | % | 1 | 0
L 7890 | Miscellaneous | 1 | allow | 1 | 150

@A 7900 | SUBTITLES, CLOSED CAPTIONS, ACCESSIBILITY, ADD'L REQUIRED ITEMS
L 7910 | Translation & Subtitling (often for English master for multilingual projects) | RUNTIME | minute | 1 | 12
L 7912 | QC of Subtitles | RUNTIME | minute | 1 | 5
L 7920 | Closed Captioning (CC) (can also be used as open captions) | RUNTIME | minute | 1 | 15
L 7930 | Audio Description Services (spoken audible descriptions of all visual-only elements of the film) | RUNTIME | minute | 1 | 45
L 7940 | On-screen ASL interpreter | | allow | 1 | 6000
L 7950 | Final Transcript (including all audible and visual elements) (Locked Picture) (PA1 in-house) | | cuts | 1 | 350
L 7960 | Combined Continuity and Spotting List (CCSL) | | allow | 1 | 3350
L 7990 | Miscellaneous additional required items | 1 | allow | 1 | 150

@G admin | ADMIN/OTHER | ADMIN/OTHER TOTAL | btl
@A 8000 | INSURANCE
L 8010 | Producer's Package\n(incl. Negative/Videotape & Faulty Stock/Camera/Processing; Extra Expense; Third Party Property Damage, Miscellaneous Equipment) | 1 | year | 1 | 6000
L 8020 | General Liability | 2 | year | 1 | 2500
L 8030 | Hired and Non-owned Auto Liability | 2 | year | 1 | 500
L 8040 | Umbrella/Excess Liability | | year | 1 | 1200
L 8050 | Worker's Compensation (partly covered thru payroll service) | 2 | year | 1 | 1000
L 8060 | Additional or Owned Equipment Coverage | | year | 1 | 1250
L 8070 | Special Coverages (e.g. Cast coverage, Kidnap, Ransom and Extortion coverage etc.) | | year | 1 |
L 8080 | Errors & Omissions Insurance | 1 | flat | 1 | 4200
L 8085 | Loss, Damage & Repair | 1 | allow | 1 | 1000
L 8090 | Miscellaneous Additional Insurance Premiums | 1 | allow | 1 | 150

@A 8100 | COVID-19
L 8110 | COVID Coordinator | | days | 1 |
L 8120 | PPE (N95 Masks etc.) | | allow | 1 |
L 8130 | Cleansing Supplies (Hand Sanitizer, Disinfecting Wipes, etc.) | | allow | 1 |
L 8140 | Rapid self-tests | | allow | 1 |
L 8150 | PCR Lab Tests | | allow | 1 |
L 8190 | Miscellaneous | | allow | 1 |

@A 9000 | OFFICE/ADMIN
L 9010 | Office Equipment (incl. computers, printers, scanners, networking, etc.) | TOTAL_MONTHS | months | 1 | 180
L 9015 | Office Furnishings | | allow | 1 | 2500
L 9020 | Office Software & Cloud Services (GSuite, MS Teams, etc.) 7ppl | TOTAL_MONTHS | months | 7 | 14
L 9030 | Office Supplies | TOTAL_MONTHS | months | 1 | 45
L 9040 | Photocopy & Fax | TOTAL_MONTHS | months | 1 | 12
L 9050 | Postage/Messenger/Courier | TOTAL_MONTHS | months | 1 | 90
L 9060 | Office Meals & Craft Service (Working Meals/Deadlines) | TOTAL_MONTHS | months | 1 | 180
L 9070 | Production Office - Rent\n(Fully accessible office incl. parking, offices, bathrooms, etc. See 9080.) | TOTAL_MONTHS | months | 1 | 1500
L 9071 | Production Office - Parking Spaces (x3) | TOTAL_MONTHS | months | 3 | 25
L 9072 | Production Office - Electric/Water/Gas/Alarm | TOTAL_MONTHS | months | 1 | 200
L 9073 | Production Office - Telephone/High Speed Internet | TOTAL_MONTHS | months | 1 | 65
L 9074 | Production Office - Cleaning Service | TOTAL_MONTHS | months | 1 | 260
L 9080 | Accessibility for production office\n(Accessibility requirements will vary and could include a fully wheelchair-accessible production office, modified desks and/or chairs, screenreaders, accessible toilets, additional lighting, floor markings, rest space, quiet space, interpreter rest space, service animal rest space, etc.) | 1 | allow | 1 | 1000
L 9090 | Miscellaneous | 1 | allow | 1 | 150

@A 9100 | PROFESSIONAL SERVICES
L 9110 | Production Legal & Clearance Counsel | 1 | allow | 1 | 15000
L 9120 | Fact-Checking | 50 | hours | 1 | 50
L 9130 | Title Report | 1 | flat | 1 | 400
L 9140 | Accounting & Bookkeeping Services | TOTAL_MONTHS | months | 1 | 600
L 9141 | LLC/Corp Entity Formation | 1 | allow | 1 | 500
L 9142 | LLC/Corp Tax Prep | 2 | years | 1 | 1200
L 9143 | LLC/Corp Taxes | 2 | years | 1 | 25
L 9150 | Copyright Registration | 1 | allow | 1 | 65
L 9160 | MPAA Rating | | allow | 1 | 5000
L 9170 | International Currency Exchange Gain/Loss | | allow | 1 | 0
L 9175 | Bank Fees | TOTAL_MONTHS | months | 1 | 20

@G promo | PUBLICITY, PROMOTION, WEBSITE, FESTIVALS, IMPACT, DISTRIBUTION | SUBTOTAL PUBLICITY, PROMO, WEB, FESTS, IMPACT, DISTRIB | other
@A 10000 | PUBLICITY, PROMOTION, WEB, FESTIVALS, IMPACT, DISTRIBUTION
N | Excluded from production budget by some funders.
S 10000 | PROMOTIONAL MATERIALS
L 10010 | Poster/Key Art Design | 1 | flat | 1 | 4000
L 10020 | Poster reproduction (offset printing) | 100 | pieces | 1 | 1.5
L 10030 | Postcards (4.25" x 6", 4-color both sides) | 3000 | pieces | 1 | 0.04
L 10040 | PDF Electronic Press Kits | | allow | 1 | 565
L 10050 | Trailer & Promo Clips - Editing | 2 | weeks | 1 | 3000
L 10060 | Trailer & Promo Clips - Finishing, Mix & Delivery | 1 | allow | 1 | 2000
L 10070 | Website Design & 1yr domain/hosting/maintenance | 1 | allow | 1 | 4000
G 10080 | Trailer & Promo Clips - Subtitling, Closed Captions, Accessibility
L | Translation & Subtitling (often for English master for multilingual projects) | 10 | minute | 1 | 12
L | Closed Captioning (CC) or Open Captioning (OC) | 10 | minute | 1 | 15
L | Audio Description Services (spoken audible descriptions of all visual-only elements of the film) | 10 | minute | 1 | 45
L | On-screen ASL interpreter | | allow | 1 | 800
L | Transcript (including all audible and visual elements) | 1 | allow | 1 | 300
L 10090 | Misc Promotional Materials | | allow | 1 | 150
S 10100 | PROMOTION & PUBLICITY SERVICES
L 10110 | Publicist | 1 | allow | 1 | 10000
L 10120 | Social Media Promotion/Community Management | | months | 1 | 2000
L 10130 | Accessibility Coordinator/ Production Access Coordinator | | days | 1 | 450
L 10190 | Misc Promotion & Publicity Services | | allow | 1 | 150
S 11000 | FILM FESTIVALS
L 11010 | Application Fees | 10 | festivals | 1 | 50
L 11020 | DCP Shipping | 3 | festivals | 1 | 80
S 12000 | IMPACT, OUTREACH AND EDUCATION
N | This section mentions a few line items that could help with assessing impact, outreach and education. An extensive impact campaign requires its own separate budget. For impact resources, including sample budgets, visit Doc Society's ImpactGuide.org
L 12010 | Impact Agency Consultant Fee to assess impact potential/strategy | 1 | allow | 1 | 2500
L 12020 | Braintrust & Consultant Fees to assess impact potential/strategy | 1 | allow | 1 | 4000
L 12030 | Impact Proposal & Budget | 1 | allow | 1 | 1000
L 12080 | Accessibility for Impact, Outreach and Education | | allow | 1 |
S 13000 | HYBRID DISTRIBUTION
L 13010 | Distribution Consultation to evaluate hybrid distribution | 1 | allow | 1 | 2000
L 13020 | Hybrid Distribution Proposal & Budget | | allow | 1 | 1000
S 14000 | FESTIVALS, IMPACT, DISTRIBUTION TRAVEL
L 14010 | Airfare/Railfare | 3 | R/T | 1 | 400
L 14020 | Add'l baggage fees for equipment | 0 | fees | 1 | 75
L 14030 | Hotel/Lodging | 3 | hotel nights | 2 | 200
L 14040 | Local Transport/Taxis/Car Service/Car Rental/Public Transport | 1 | allow | 1 | 200
L 14050 | Meals & Per Diem | 3 | days | 2 | 70
L 14080 | Accessibility for Travel (see 1280 for details) | | allow | 1 | 500
L 14090 | Misc Festival Travel | 1 | allow | 1 | 150
S 15000 | AWARDS CAMPAIGN
N | Excluded from production budget by some funders.
L 15010 | Publicist | | allow | 1 |
L 15020 | Screenings | | allow | 1 |
L 15021 | Venue Rentals | | allow | 1 |
L 15022 | Catering | | allow | 1 |
L 15030 | Advertising | | allow | 1 |
L 15040 | Social Media | | allow | 1 |
L 15050 | E-blasts | | allow | 1 |
L 15060 | Campaign Costs | | allow | 1 |
L 15090 | Misc Awards Campaign costs | | allow | 1 | 150
S 15100 | AWARDS TRAVEL
L 15110 | Airfare/Railfare | | allow | 1 |
L 15120 | Add'l baggage fees for equipment | | allow | 1 |
L 15130 | Hotel/Lodging | | allow | 1 |
L 15140 | Local Transport/Taxis/Car Service/Car Rental/Public Transport | | allow | 1 |
L 15150 | Meals & Per Diem | | allow | 1 |
L 15180 | Accessibility for Travel (see 1280 for details) | | allow | 1 |
L 15190 | Misc Awards Travel | | allow | 1 | 150
`;
