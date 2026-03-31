export interface Location {
  name: string;
  roles: string[];
}

export const LOCATIONS: Location[] = [
  // Everyday places
  { name: "Hospital", roles: ["Doctor", "Nurse", "Patient", "Surgeon"] },
  { name: "School", roles: ["Teacher", "Student", "Principal", "Janitor"] },
  { name: "Beach", roles: ["Lifeguard", "Tourist", "Surfer", "Ice Cream Vendor"] },
  { name: "Airport", roles: ["Pilot", "Passenger", "Security Guard", "Flight Attendant"] },
  { name: "Restaurant", roles: ["Chef", "Waiter", "Manager", "Food Critic"] },
  { name: "Movie Theater", roles: ["Ticket Seller", "Projectionist", "Popcorn Vendor", "Moviegoer"] },
  { name: "Library", roles: ["Librarian", "Student", "Author", "Researcher"] },
  { name: "Gym", roles: ["Personal Trainer", "Athlete", "Receptionist", "Yoga Instructor"] },
  { name: "Supermarket", roles: ["Cashier", "Stock Worker", "Manager", "Shopper"] },
  { name: "Bank", roles: ["Manager", "Teller", "Security Guard", "Customer"] },
  { name: "Hotel", roles: ["Concierge", "Guest", "Bellhop", "Housekeeper"] },
  { name: "Police Station", roles: ["Detective", "Officer", "Suspect", "Dispatcher"] },
  { name: "Fire Station", roles: ["Firefighter", "Captain", "Paramedic", "Dispatcher"] },
  { name: "Dentist Office", roles: ["Dentist", "Dental Hygienist", "Receptionist", "Patient"] },
  { name: "Pharmacy", roles: ["Pharmacist", "Customer", "Delivery Person", "Technician"] },
  { name: "Bakery", roles: ["Baker", "Cake Decorator", "Cashier", "Delivery Driver"] },
  { name: "Train", roles: ["Conductor", "Passenger", "Engineer", "Dining Car Attendant"] },
  { name: "Wedding", roles: ["Bride", "Groom", "Best Man", "Wedding Planner"] },

  // Fun & adventurous
  { name: "Space Station", roles: ["Astronaut", "Commander", "Engineer", "Scientist"] },
  { name: "Pirate Ship", roles: ["Captain", "First Mate", "Navigator", "Sailor"] },
  { name: "Circus", roles: ["Ringmaster", "Acrobat", "Clown", "Animal Tamer"] },
  { name: "Haunted House", roles: ["Ghost", "Witch", "Terrified Visitor", "Paranormal Investigator"] },
  { name: "Casino", roles: ["Dealer", "High Roller", "Security Guard", "Bartender"] },
  { name: "Secret Lab", roles: ["Lead Scientist", "Lab Assistant", "Security Guard", "Test Subject"] },
  { name: "Submarine", roles: ["Captain", "Navigator", "Sonar Operator", "Cook"] },
  { name: "Cruise Ship", roles: ["Captain", "Passenger", "Entertainment Director", "Crew Member"] },
  { name: "Amusement Park", roles: ["Ride Operator", "Tourist", "Mascot", "Food Vendor"] },
  { name: "Ski Resort", roles: ["Ski Instructor", "Skier", "Lift Operator", "Lodge Manager"] },
  { name: "Medieval Castle", roles: ["King", "Knight", "Jester", "Blacksmith"] },
  { name: "Jungle", roles: ["Explorer", "Local Guide", "Wildlife Photographer", "Botanist"] },
  { name: "Antarctic Base", roles: ["Scientist", "Penguin Researcher", "Engineer", "Cook"] },
  { name: "Underwater Base", roles: ["Marine Biologist", "Diver", "Commander", "Mechanic"] },
  { name: "Viking Ship", roles: ["Viking Chief", "Warrior", "Navigator", "Cook"] },
  { name: "Escape Room", roles: ["Game Master", "Puzzle Expert", "First Timer", "Speed Runner"] },
  { name: "Race Track", roles: ["Race Car Driver", "Pit Crew", "Race Official", "Commentator"] },
  { name: "Vampire Castle", roles: ["The Count", "Butler", "Terrified Visitor", "Vampire Hunter"] },
  { name: "Witch's Cottage", roles: ["Witch", "Black Cat Familiar", "Lost Visitor", "Apprentice"] },
  { name: "Pirate Cove", roles: ["Pirate Captain", "Treasure Hunter", "Merchant", "Castaway"] },
  { name: "Haunted Cemetery", roles: ["Gravedigger", "Ghost Hunter", "Mourner", "Groundskeeper"] },

  // Sports & entertainment
  { name: "Football Stadium", roles: ["Player", "Coach", "Referee", "Commentator"] },
  { name: "Art Museum", roles: ["Curator", "Artist", "Security Guard", "Visitor"] },
  { name: "Zoo", roles: ["Zookeeper", "Veterinarian", "Visitor", "Ticket Inspector"] },
  { name: "Night Club", roles: ["DJ", "Bouncer", "Bartender", "VIP Guest"] },
  { name: "Fashion Show", roles: ["Designer", "Model", "Photographer", "Judge"] },
  { name: "Radio Station", roles: ["DJ", "Sound Engineer", "Producer", "Celebrity Guest"] },
  { name: "Brewery", roles: ["Head Brewer", "Bartender", "Tour Guide", "Delivery Driver"] },
  { name: "Yoga Studio", roles: ["Instructor", "Beginner", "Advanced Student", "Studio Owner"] },
  { name: "Cooking Class", roles: ["Chef Instructor", "Eager Student", "Food Critic", "Sous Chef"] },
  { name: "Sushi Restaurant", roles: ["Sushi Chef", "Server", "Regular Customer", "Manager"] },
  { name: "Farm", roles: ["Farmer", "Veterinarian", "Crop Inspector", "Farmhand"] },
  { name: "Prison", roles: ["Warden", "Guard", "Prisoner", "Visitor"] },

  // Extra fun
  { name: "Spaceship Bridge", roles: ["Captain", "Navigator", "Science Officer", "Communications Officer"] },
  { name: "Retirement Home", roles: ["Resident", "Nurse", "Activities Director", "Visitor"] },
  { name: "Toy Factory", roles: ["Toy Designer", "Factory Worker", "Quality Inspector", "Delivery Elf"] },
  { name: "Haunted Ship", roles: ["Ghost Captain", "Cursed Sailor", "Ghost Hunter", "Treasure Seeker"] },
  { name: "Secret Agent HQ", roles: ["Spy Director", "Field Agent", "Tech Expert", "Double Agent"] },
  { name: "Mountain Cabin", roles: ["Hiker", "Park Ranger", "Survivalist", "Lost Traveler"] },
  { name: "Game Show Set", roles: ["Host", "Contestant", "Producer", "Audience Member"] },
  { name: "Dragon's Lair", roles: ["Dragon", "Knight", "Princess", "Bard"] },
];

export function pickRandomLocation(): Location {
  return LOCATIONS[Math.floor(Math.random() * LOCATIONS.length)];
}

export function getLocationNames(): string[] {
  return LOCATIONS.map((l) => l.name).sort();
}
