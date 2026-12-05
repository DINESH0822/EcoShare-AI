export interface StorySceneSpec {
  id: number;
  shortLabel: string;
  title: string;
  caption: string;
  locationTag: string;
  durationMs: number;
}

export const STORY_SCENES: StorySceneSpec[] = [
  {
    id: 0,
    shortLabel: "Donor Sources",
    title: "Connecting Food Donors Across Communities",
    caption: "Hotels • Restaurants • Catering • Events • Hostels • Homes",
    locationTag: "Verified Surplus Food Sources",
    durationMs: 6000,
  },
  {
    id: 1,
    shortLabel: "Safe Packaging",
    title: "Safe Food Collection & Packaging",
    caption:
      "Untouched surplus meals are inspected, portioned into food-grade containers, sealed, and boxed for pickup.",
    locationTag: "Hygienic Prep & Sealing",
    durationMs: 5000,
  },
  {
    id: 2,
    shortLabel: "Volunteer Pickup",
    title: "Volunteer Pickup & Delivery",
    caption:
      "An adult volunteer arrives at the donor location, collects the sealed boxes, and secures them onto the motorcycle.",
    locationTag: "Donor Pickup Point",
    durationMs: 5000,
  },
  {
    id: 3,
    shortLabel: "Urban Transit",
    title: "Volunteer Pickup & Delivery",
    caption:
      "Travelling safely through city corridors with insulated food packages secured on the rear cargo rack.",
    locationTag: "City Delivery Route",
    durationMs: 6000,
  },
  {
    id: 4,
    shortLabel: "NGO Receipt",
    title: "Food Delivered to Verified NGOs",
    caption:
      "Independent charitable trusts, shelters, orphanages, old-age homes, and community kitchens receive and inspect packages.",
    locationTag: "Independent Receiving Organizations",
    durationMs: 6000,
  },
  {
    id: 5,
    shortLabel: "Distribution",
    title: "Meals Reaching Communities in Need",
    caption:
      "NGO staff organize and serve prepared meals respectfully to individuals and families.",
    locationTag: "Community Dining & Relief",
    durationMs: 6000,
  },
];

export const TOTAL_STORY_DURATION_MS = STORY_SCENES.reduce(
  (sum, scene) => sum + scene.durationMs,
  0
);
