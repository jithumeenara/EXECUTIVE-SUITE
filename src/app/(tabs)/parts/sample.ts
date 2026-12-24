import type { Status } from "@/components/ui/status";

// Invented sample details from the prototypes. Never seeded into any database.
export type SampleProgramme = { id: string; day: number; start: string; title: string; place: string; status: Status; to?: string };

export const SAMPLE: SampleProgramme[] = [
  { id: "p1", day: 0, start: "07:30", title: "വർക്ക് അവലോകന യോഗം", place: "ഗസ്റ്റ് ഹൗസ്, കൊല്ലം", status: "done" },
  { id: "p2", day: 0, start: "18:00", title: "ക്ഷേത്രോത്സവ ഉദ്ഘാടനം", place: "ശാസ്താംകോട്ട", status: "next" },
  { id: "p3", day: 1, start: "10:00", title: "സ്കൂൾ കെട്ടിട ഉദ്ഘാടനം", place: "കുണ്ടറ", status: "next" },
  { id: "p4", day: 1, start: "12:00", title: "കല്യാണം", place: "കൊട്ടാരക്കര", status: "next" },
  { id: "p5", day: 1, start: "17:00", title: "വായനശാല വാർഷികം", place: "ഓച്ചിറ", status: "next" },
  { id: "p6", day: 1, start: "19:30", title: "ജന്മദിനാഘോഷം", place: "കൊല്ലം", status: "next" },
  { id: "p7", day: 3, start: "09:30", title: "റോഡ് പണി പരിശോധന", place: "പത്തനാപുരം", status: "next" },
  { id: "p8", day: 4, start: "14:30", title: "കുടുംബശ്രീ യോഗം", place: "ചാത്തന്നൂർ", status: "put", to: "29/12" },
  { id: "p9", day: -1, start: "10:00", title: "അങ്കണവാടി ഉദ്ഘാടനം", place: "ചവറ", status: "ask" },
  { id: "p10", day: -2, start: "18:30", title: "കല്യാണ സൽക്കാരം", place: "കഴക്കൂട്ടം", status: "no" },
];
