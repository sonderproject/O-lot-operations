// Policy and reference text from the roster workbook (Suspensions policy table and Post Reference Matrix).
// No client data. Regenerate by hand if the org changes these sheets.
export const SUSPENSION_POLICY: { no: string; behavior: string; examples: string; timeframe: string }[] = [
 {
  "no": "1",
  "behavior": "Use of violence, threats of use of violence, or other actions that are physically aggressive, threatening, or create an unsafe or hostile environment for Participants and/or staff.",
  "examples": "Includes, but is not limited to: Physical violence, assault, or battery; Verbal threats of physical/sexual violence; Unwanted physical touch, sexual assault, sexual battery or sexual harassment; Use of hateful or discriminatory language.",
  "timeframe": "Up to 4 months"
 },
 {
  "no": "2",
  "behavior": "Possession of weapons or conducting illegal activity on the premises.",
  "examples": "Includes, but is not limited to: Theft; Possession, sale, or use of controlled substances that are illegal in California; Property damage or vandalism.",
  "timeframe": "Up to 30 days"
 },
 {
  "no": "3",
  "behavior": "Refusing to submit to a search of person or property when staff deem there is an urgent safety-related reason to conduct one and/or refusing to relinquish weapons or items that could be used as weapons, illegal narcotics, or contraband.",
  "examples": "Refusal to comply with urgent safety searches or to surrender prohibited items.",
  "timeframe": "Up to 30 days"
 },
 {
  "no": "4",
  "behavior": "Defiance of any applicable public health order or medical directive related to communicable infectious diseases.",
  "examples": "Such diseases include, but are not limited to, COVID-19, Mpox, Tuberculosis, MRSA, Hepatitis, and Scabies.",
  "timeframe": "Based on public health guidelines"
 },
 {
  "no": "5",
  "behavior": "Unwelcome physical contact.",
  "examples": "Any intentional and non-consensual touching or physical contact that reasonably makes another individual feel uncomfortable or unsafe.",
  "timeframe": ""
 },
 {
  "no": "6",
  "behavior": "Verbal abuse.",
  "examples": "Use of language intended to bully, demean, frighten, intimidate or control another person.",
  "timeframe": ""
 },
 {
  "no": "7",
  "behavior": "Display of pornographic or offensive material.",
  "examples": "Displaying images, videos or audio of pornographic materials in a public fashion.",
  "timeframe": ""
 },
 {
  "no": "8",
  "behavior": "Publicly engaging in sexual activity.",
  "examples": "Engaging in any sexual activity within the shelter.",
  "timeframe": ""
 },
 {
  "no": "9",
  "behavior": "Creating a health or safety risk by failing to maintain living area or by unsafely storing materials.",
  "examples": "Includes maintaining personal belongings in a manner that creates hazards, unsafe conditions, or blocks paths of travel for clients and staff.",
  "timeframe": ""
 },
 {
  "no": "10",
  "behavior": "Lack of personal hygiene that creates conflict with other Participants or unhealthy living conditions.",
  "examples": "Failure to maintain individual cleanliness which results in an unhealthy living environment for nearby Participants or staff.",
  "timeframe": ""
 },
 {
  "no": "11",
  "behavior": "Failure to care for the well-being of pets or support animals.",
  "examples": "Pets and support animals must be adequately cared for and managed to ensure safe interactions with other Participants and animals on-site. A violation of this expectation will result in the exit of the pet/support animal, not the Participant.",
  "timeframe": ""
 },
 {
  "no": "12",
  "behavior": "Use or possession of drugs, substances or alcohol while on the program site.",
  "examples": "Use or possession of controlled substances that are legal in California or alcohol while at the program site.",
  "timeframe": ""
 },
 {
  "no": "13",
  "behavior": "Failure to comply with site security, entry and exit policies.",
  "examples": "Accessing areas labeled 'Staff Only' and entering or exiting the site through locations other than the designated entrance/exit.",
  "timeframe": ""
 },
 {
  "no": "14",
  "behavior": "Smoking or vaping outside of designated areas.",
  "examples": "Instances in which a Participant smokes or vapes in an area other than the designated smoking area.",
  "timeframe": ""
 },
 {
  "no": "15",
  "behavior": "Facilitating the entry of unauthorized visitors to the Shelter.",
  "examples": "Instances in which a Participant has brought in unauthorized visitors or advised non-enrolled individuals that they can enter without clearance by staff.",
  "timeframe": ""
 },
 {
  "no": "16",
  "behavior": "Recording video or taking photos without authorization by the subjects of the videos or photos.",
  "examples": "Recording video or taking photos of other Participants, staff, volunteers and pets/support animals without consent.",
  "timeframe": ""
 }
];
export const POST_RULE = "Rule: Always verify Name + Clarity ID first. Pick the exact Dropdown Category below and list specific item quantities in the note.";
export const POST_MATRIX: { trigger: string; category: string; clarity: string; example: string }[] = [
 {
  "trigger": "Showers & Towels: Shower access, towels",
  "category": "Basic Needs / Hygiene / Food",
  "clarity": "Pending Entry",
  "example": "Provided shower access and 1 towel at front post."
 },
 {
  "trigger": "Personal Hygiene: Razors, body wash, shampoo, conditioner, toothbrush, toothpaste, combs, brushes",
  "category": "Basic Needs / Hygiene / Food",
  "clarity": "Pending Entry",
  "example": "Issued hygiene supplies: 1 razor, toothbrush, toothpaste, shampoo, and comb."
 },
 {
  "trigger": "Clothing, Footwear & Warmth: Clothing item, shoes, sandals, handwarmers",
  "category": "Basic Needs / Hygiene / Food",
  "clarity": "Pending Entry",
  "example": "Provided 1 clothing item, 1 pair of sandals, and 2 handwarmers."
 },
 {
  "trigger": "Transit: Bus passes, trolley tokens, transit vouchers",
  "category": "Transportation / Bus Pass",
  "clarity": "Pending Entry",
  "example": "Issued 1 bus pass for medical/benefits appointment."
 },
 {
  "trigger": "Community Queue Check-In: Quick lobby greeting, mail check, verifying active phone/contact",
  "category": "Community Queue Check-In",
  "clarity": "Pending Entry",
  "example": "In-person check-in at post; resident confirmed active phone number and queue status."
 },
 {
  "trigger": "Partner Referrals: Warm handoff or info for medical clinic, DMV, benefits, legal aid",
  "category": "Referral / Warm Handoff",
  "clarity": "Pending Entry",
  "example": "Provided referral info and directions to partner clinic."
 },
 {
  "trigger": "Escalations & Docs: Lost ID/SS card, updated phone number, or resident requests Case Manager",
  "category": "Vital Documents Assistance",
  "clarity": "Needs Follow-Up",
  "example": "Resident reported lost ID; flagged for case manager follow-up."
 }
];
