// What scripts/seed-demo-events.mjs puts in the catalogue. Pure data and dates:
// nothing here reads a file, a clock or the network.
//
// The films are real and their facts were read from Wikipedia on 22 December
// 2026. Everything else is invented: cinemas, showtimes, prices, and every
// concert, comedy night, match and fair. No real performer, team or venue is
// named, because these pages offer tickets. Each description says so.

const filmNote =
  "Demo listing for a course project. The film is real; the cinema, showtimes and prices are made up.";
const eventNote =
  "Demo listing for a course project. The event, venue and prices are made up.";
const eventNoteBangla =
  "এটি একটি কোর্স প্রকল্পের নমুনা। অনুষ্ঠান, স্থান ও দাম কাল্পনিক।";

/** Each signs in as its own host account, so organizer names differ. */
export const hosts = {
  cinema: {
    organizer: "TixWix Demo Cinemas",
    about:
      "Demo account for a university course project. It lists real films with made-up showtimes.",
  },
  live: {
    organizer: "TixWix Demo Live",
    about:
      "Demo account for a university course project. It lists made-up concerts, comedy nights and fairs.",
  },
  sports: {
    organizer: "TixWix Demo Sports",
    about:
      "Demo account for a university course project. It lists made-up matches and races.",
  },
};

const cinemas = {
  lantern: ["Lantern Cinema", "Road 27, Dhanmondi", "Dhaka"],
  riverside: ["Riverside Cinema", "Sadarghat Terminal Road", "Dhaka"],
  northside: ["Northside Screens", "Sector 7, Uttara", "Dhaka"],
  port: ["Port City Screens", "GEC Circle", "Chattogram"],
  hillside: ["Hillside Picture House", "Zindabazar", "Sylhet"],
};
const large = [8, 12];
const small = [4, 6];

/** `from` is the release date; no showing is listed before it. `opens` is the
    first day it plays, counted from today and 3 if left out. The catalogue sorts
    by date, so spreading these mixes films with everything else on page one.
    `poster` is the file name on English Wikipedia. */
const films = [
  {
    key: "avengers-doomsday",
    opens: 1,
    title: "Avengers: Doomsday",
    from: "2026-12-18",
    minutes: 150,
    cinema: "lantern",
    seats: large,
    taka: 650,
    poster: "Avengers Doomsday poster.jpg",
    text: "Doctor Doom sets the multiverse falling in on itself, and the Avengers, the Fantastic Four and the X-Men have to stand together to save three universes at once.\n\nDirected by Anthony and Joe Russo, with Robert Downey Jr. as Victor von Doom. In English, 2 hours 30 minutes.",
  },
  {
    key: "dune-part-three",
    opens: 1,
    title: "Dune: Part Three",
    from: "2026-12-17",
    minutes: 150,
    cinema: "riverside",
    seats: large,
    taka: 600,
    poster: "Dune Part Three poster.jpg",
    text: "Paul Atreides rules the known universe and has to live with what it cost. The last film in Denis Villeneuve's trilogy from the novels by Frank Herbert.\n\nWith Timothée Chalamet, Zendaya, Jason Momoa and Florence Pugh. In English, 2 hours 30 minutes.",
  },
  {
    key: "jumanji-open-world",
    title: "Jumanji: Open World",
    from: "2026-12-25",
    minutes: 126,
    cinema: "northside",
    seats: large,
    taka: 500,
    poster: "Jumanji Open World poster.jpg",
    text: "A repair man switches the old console back on, and this time the game comes out into the real world.\n\nDirected by Jake Kasdan, with Dwayne Johnson, Jack Black, Kevin Hart and Karen Gillan. In English, 2 hours 6 minutes.",
  },
  {
    key: "king",
    opens: 2,
    title: "King",
    from: "2026-12-24",
    minutes: 197,
    cinema: "port",
    seats: large,
    taka: 550,
    poster: "King (Hindi film).jpg",
    text: "An action thriller directed by Siddharth Anand, with Shah Rukh Khan, and Suhana Khan in her first film for cinemas.\n\nAlso with Deepika Padukone, Abhishek Bachchan and Rani Mukerji. In Hindi, 3 hours 17 minutes.",
  },
  {
    key: "werwulf",
    title: "Werwulf",
    from: "2026-12-25",
    minutes: 120,
    cinema: "hillside",
    seats: small,
    taka: 450,
    poster: "Werwulf poster.jpg",
    text: "England in the fourteenth century. Something is hunting around the town, and one family is in its path. A gothic folk horror film from Robert Eggers.\n\nWith Aaron Taylor-Johnson, Willem Dafoe and Lily-Rose Depp. In English, 2 hours. Not for children.",
  },
  {
    key: "angry-birds-3",
    opens: 1,
    title: "The Angry Birds Movie 3",
    from: "2026-12-23",
    minutes: 98,
    cinema: "northside",
    seats: large,
    taka: 400,
    poster: "The Angry Birds Movie 3 teaser poster.jpg",
    text: "Red, Chuck and Bomb are back in a third animated comedy, directed by John Rice.\n\nWith the voices of Jason Sudeikis, Josh Gad, Rachel Bloom and Danny McBride. In English, 1 hour 38 minutes.",
  },
  {
    key: "violent-night-2",
    opens: 2,
    title: "Violent Night 2",
    from: "2026-12-04",
    minutes: 110,
    cinema: "riverside",
    seats: small,
    taka: 450,
    poster: "Violent Night 2 poster.jpeg",
    text: "Santa Claus lands on his own naughty list, hides in a shopping mall, and ends up defending its staff from a crime boss.\n\nDirected by Tommy Wirkola, with David Harbour and Kristen Bell. In English, 1 hour 50 minutes. Not for children.",
  },
  {
    key: "sunrise-on-the-reaping",
    title: "The Hunger Games: Sunrise on the Reaping",
    from: "2026-11-20",
    minutes: 158,
    cinema: "lantern",
    seats: large,
    taka: 500,
    poster: "The Hunger Games - Sunrise on the Reaping poster.jpg",
    text: "Before he was Katniss's mentor, Haymitch Abernathy was a tribute himself. From the 2025 novel by Suzanne Collins.\n\nDirected by Francis Lawrence, with Joseph Zada, Jesse Plemons, Ralph Fiennes and Elle Fanning. In English, 2 hours 38 minutes.",
  },
  {
    key: "hexed",
    opens: 2,
    title: "Hexed",
    from: "2026-11-25",
    minutes: 103,
    cinema: "hillside",
    seats: small,
    taka: 350,
    poster: "Hexed poster.jpg",
    text: "Billie finds out she has magic, and it carries her out of the suburbs and into Hexe, a world of witches. From Walt Disney Animation Studios.\n\nWith the voices of Hailee Steinfeld, Rashida Jones and Jodie Foster. In English, 1 hour 43 minutes.",
  },
  {
    key: "focker-in-law",
    title: "Focker In-Law",
    from: "2026-11-25",
    minutes: 105,
    cinema: "port",
    seats: small,
    taka: 400,
    poster: "Focker In-Law poster.jpg",
    text: "The fourth comedy in the series that began with Meet the Parents, written and directed by John Hamburg.\n\nRobert De Niro, Ben Stiller and Owen Wilson return, and Ariana Grande joins them. In English, 1 hour 45 minutes.",
  },
  {
    key: "cat-in-the-hat",
    title: "The Cat in the Hat",
    from: "2026-11-06",
    minutes: 107,
    cinema: "lantern",
    seats: large,
    taka: 350,
    poster: "The Cat in the Hat (2026 film poster).png",
    text: "The Cat has one last chance to do his job, which is to cheer up Gabby and Sebastian. An animated film from the book by Dr. Seuss.\n\nWith the voices of Bill Hader, Quinta Brunson and Bowen Yang. In English, 1 hour 47 minutes.",
  },
  {
    key: "godzilla-minus-zero",
    title: "Godzilla Minus Zero",
    from: "2026-11-03",
    minutes: 135,
    cinema: "riverside",
    seats: large,
    taka: 500,
    poster: "Godzilla Minus Zero poster.jpg",
    text: "Japan in 1949 is still rebuilding when a new threat arrives: King Ghidorah. The sequel to Godzilla Minus One, written and directed by Takashi Yamazaki.\n\nWith Ryunosuke Kamiki and Minami Hamabe. In Japanese, 2 hours 15 minutes.",
  },
];

/** `sessions` are [days from today, Dhaka start time, minutes].
    `tickets` are [name, taka, capacity]; `seats` maps the first one.
    The 3D sports room is a football ground, so only football has seats there.
    `art` picks the colours of a poster drawn in code. */
const others = [
  {
    key: "monsoon-static",
    host: "live",
    category: "concert",
    title: "Monsoon Static",
    venue: ["Tin Roof Hall", "Road 12, Dhanmondi", "Dhaka"],
    sessions: [
      [1, "19:00", 180],
      [3, "19:00", 180],
    ],
    tickets: [
      ["Hall seat", 1200, 96],
      ["Standing floor", 600, 150],
    ],
    seats: large,
    art: 0,
    text: "Four bands, one night, and a set built around the sound of rain on tin roofs.\n\nDoors open an hour before the first set. Seats are numbered in the hall; the floor is standing.",
  },
  {
    key: "megher-pore-rod",
    host: "live",
    category: "concert",
    title: "মেঘের পরে রোদ",
    venue: ["নদীপাড় মিলনায়তন", "ধানমন্ডি", "ঢাকা"],
    sessions: [[6, "18:30", 150]],
    tickets: [["সাধারণ আসন", 500, 24]],
    seats: small,
    art: 1,
    text: "গান ও কবিতার এক সন্ধ্যা। পুরোনো সুর, নতুন কণ্ঠ।\n\nঅনুষ্ঠান শুরুর এক ঘণ্টা আগে গেট খুলবে।",
    bangla: true,
  },
  {
    key: "bassline-warehouse",
    host: "live",
    category: "concert",
    title: "Bassline Warehouse",
    venue: ["Dock 4", "Agrabad Commercial Area", "Chattogram"],
    sessions: [[9, "21:00", 240]],
    tickets: [
      ["Early entry", 800, 100],
      ["General admission", 1000, 300],
    ],
    art: 6,
    text: "Drum and bass until one in the morning. Standing only, ages 18 and over.",
  },
  {
    key: "strings-after-dark",
    host: "live",
    category: "concert",
    title: "Strings After Dark",
    venue: ["Tin Roof Hall", "Road 12, Dhanmondi", "Dhaka"],
    sessions: [
      [15, "20:00", 90],
      [16, "20:00", 90],
    ],
    tickets: [["Hall seat", 1500, 96]],
    seats: large,
    art: 3,
    text: "A string quartet plays by lamplight for ninety minutes, without a break.",
  },
  {
    key: "nobody-laughs-in-mirpur",
    host: "live",
    category: "comedy",
    title: "Nobody Laughs in Mirpur",
    venue: ["Basement 27", "Road 11, Banani", "Dhaka"],
    sessions: [
      [1, "20:00", 120],
      [8, "20:00", 120],
      [15, "20:00", 120],
    ],
    tickets: [["Seat", 350, 24]],
    seats: small,
    art: 4,
    text: "Six stand-ups try new material. Some of it will work. Ages 16 and over.",
  },
  {
    key: "two-mics-one-rickshaw",
    host: "live",
    category: "comedy",
    title: "Two Mics, One Rickshaw",
    venue: ["Basement 27", "Road 11, Banani", "Dhaka"],
    sessions: [
      [5, "20:00", 90],
      [12, "20:00", 90],
    ],
    tickets: [["Seat", 400, 24]],
    seats: small,
    art: 2,
    text: "An improvised double act. You supply the destination.",
  },
  {
    key: "the-late-late-tea-stall",
    host: "live",
    category: "comedy",
    title: "The Late, Late Tea Stall",
    venue: ["Platform Two", "Station Road", "Chattogram"],
    sessions: [
      [7, "21:00", 100],
      [8, "21:00", 100],
    ],
    tickets: [
      ["Table seat", 600, 48],
      ["Standing", 300, 40],
    ],
    seats: [4, 12],
    art: 1,
    text: "Stories, songs and bad advice from behind a tea counter. Tea is included.",
  },
  {
    key: "open-mic-new-year",
    host: "live",
    category: "comedy",
    title: "New Year, Same Jokes: open mic",
    venue: ["Basement 27", "Road 11, Banani", "Dhaka"],
    sessions: [[13, "19:30", 150]],
    tickets: [["Entry", 200, 60]],
    art: 5,
    text: "Anyone can sign up for five minutes at the door. A bell rings at six.",
  },
  {
    key: "five-a-side-final",
    host: "sports",
    category: "sports",
    title: "Under the Lights: five-a-side final",
    venue: ["Northside Turf", "Sector 7, Uttara", "Dhaka"],
    sessions: [[2, "17:00", 240]],
    tickets: [
      ["Stand seat", 300, 96],
      ["Pitch side", 500, 40],
    ],
    seats: large,
    art: 5,
    text: "Eight teams, one trophy, and a very short pitch.",
  },
  {
    key: "winter-shield",
    host: "sports",
    category: "sports",
    title: "Winter Shield: seven-a-side football",
    venue: ["Lakeside Ground", "Block C, Banasree", "Dhaka"],
    sessions: [
      [1, "13:00", 300],
      [2, "13:00", 300],
    ],
    tickets: [["Stand seat", 250, 96]],
    seats: large,
    art: 2,
    text: "Sixteen teams over two days. One ticket covers every match that day.",
  },
  {
    key: "tape-ball-cup",
    host: "sports",
    category: "sports",
    title: "Port City Tape Ball Cup",
    venue: ["Harbour Ground", "Patenga Road", "Chattogram"],
    sessions: [
      [18, "14:00", 360],
      [19, "14:00", 360],
    ],
    tickets: [
      ["Covered side", 200, 150],
      ["Open side", 100, 500],
    ],
    art: 3,
    text: "Eight-over cricket under lights with a taped tennis ball. Semi-finals on the first day, the final on the second.",
  },
  {
    key: "hill-tracts-trail-run",
    host: "sports",
    category: "sports",
    title: "Hill Tracts Trail Run 25K",
    venue: ["Start line, Lakeside Field", "Rangamati Sadar", "Rangamati"],
    sessions: [[24, "06:00", 360]],
    tickets: [["Runner", 1500, 250]],
    art: 0,
    text: "A marked course with four water points and one long climb.",
  },
  {
    key: "clay-ink-and-tea",
    host: "live",
    category: "other",
    title: "Clay, Ink and Tea: a makers’ fair",
    venue: ["Old Mill Yard", "Zindabazar", "Sylhet"],
    sessions: [
      [1, "12:00", 480],
      [2, "12:00", 480],
    ],
    tickets: [["Day entry", 0, 800]],
    art: 1,
    text: "Forty stalls, two workshops, and tea from the hills behind the yard. Entry is free with a ticket.",
  },
  {
    key: "raat-barotar-natok",
    host: "live",
    category: "other",
    title: "রাত বারোটার নাটক",
    venue: ["মঞ্চঘর", "বেইলি রোড", "ঢাকা"],
    sessions: [
      [2, "19:00", 90],
      [4, "19:00", 90],
    ],
    tickets: [["আসন", 300, 48]],
    seats: [4, 12],
    art: 4,
    text: "এক রাতের গল্প, তিনটি চরিত্র, একটি বন্ধ দরজা।",
    bangla: true,
  },
  {
    key: "build-a-robot",
    host: "live",
    category: "other",
    title: "Build a Robot in an Afternoon",
    venue: ["Workshop 9", "Mohakhali", "Dhaka"],
    sessions: [[17, "14:00", 240]],
    tickets: [["Bench place", 900, 30]],
    art: 6,
    text: "A hands-on class for ages ten and up. Parts are included and you take the robot home.",
  },
  {
    key: "kite-day",
    host: "live",
    category: "other",
    title: "Kite Day",
    venue: ["Riverbank Field", "Keraniganj", "Dhaka"],
    sessions: [[25, "09:00", 480]],
    tickets: [["Entry", 100, 1000]],
    art: 2,
    text: "Bring a kite or build one on the day.",
  },
];

const hour = 3_600_000;
const day = 24 * hour;
/** Midnight in Dhaka (UTC+6, no summer time) on the day that holds `time`. */
const midnight = (time) => Math.floor((time + 6 * hour) / day) * day - 6 * hour;
const clock = (text) => {
  const [hours, minutes] = text.split(":").map(Number);
  return hours * hour + minutes * 60_000;
};
const showings = ["11:00", "14:30", "18:15", "21:30"];

/** Every event with real times, counted from `now`. */
export function demoEvents(now) {
  const today = midnight(now);
  const session = (days, start, minutes) => {
    const from = today + days * day + clock(start);
    return {
      starts_at: new Date(from).toISOString(),
      ends_at: new Date(from + minutes * 60_000).toISOString(),
    };
  };
  return [
    ...films.map((film, index) => {
      const release = Date.parse(`${film.from}T00:00:00+06:00`);
      const first = Math.max(
        film.opens ?? 3,
        Math.round((release - today) / day),
      );
      return {
        key: film.key,
        host: "cinema",
        category: "movie",
        title: film.title,
        description: `${film.text}\n\n${filmNote}`,
        // Films of one cinema play at the same hours, so each has its own hall.
        venue: [
          ...cinemas[film.cinema],
          `Hall ${films.filter(({ cinema }, n) => cinema === film.cinema && n <= index).length}`,
        ],
        // Two showings on each of eight days over three weeks.
        sessions: [0, 1, 2, 4, 7, 10, 14, 21].flatMap((offset, n) =>
          [0, 2].map((later) =>
            session(
              first + offset,
              showings[(index + n + later) % showings.length],
              film.minutes + 10,
            ),
          ),
        ),
        tickets: [["Standard seat", film.taka, film.seats[0] * film.seats[1]]],
        seats: film.seats,
        poster: { wikipedia: film.poster },
      };
    }),
    ...others.map(({ art, text, bangla, sessions, ...event }) => ({
      ...event,
      description: `${text}\n\n${bangla ? eventNoteBangla : eventNote}`,
      sessions: sessions.map((entry) => session(...entry)),
      poster: { art },
    })),
  ].map((event) => ({
    ...event,
    sessions: event.sessions.sort((a, b) =>
      a.starts_at.localeCompare(b.starts_at),
    ),
  }));
}
