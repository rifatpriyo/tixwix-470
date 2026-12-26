// Real films, concerts, shows and matches for the hosted demo, and made-up people
// who book them. Data only: scripts/seed-real-events.mjs puts it on the site.
//
// The works, artists, casts and venues are real, and `sources` says where the facts
// come from. The organizers, customers, bookings and reviews are invented, and so
// are the dates and prices, unless the last line of a description says otherwise.
const day = 86_400_000;
const hour = 3_600_000;
/** Dhaka is six hours ahead of UTC all year. */
const at = (date, time, minutes) => {
  const start = Date.parse(`${date}T${time}:00+06:00`);
  return {
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + minutes * 60_000).toISOString(),
  };
};

/** Invented organizers. No real company, cinema or artist has these names. */
export const hosts = {
  reels: {
    organizer: "Chayataru Screenings",
    about:
      "We book cinema halls in Dhaka and fill them with new films, from big spectacles to small Bangla stories.",
  },
  matinee: {
    organizer: "Rupali Raat Film Nights",
    about:
      "Late screenings of films that people want to see again on a large screen, for a small and faithful audience.",
  },
  stage: {
    organizer: "Kuashar Mancha",
    about:
      "We bring plays, comedy and filmed stage shows to halls in Dhaka, and look after the seats and the doors.",
  },
  live: {
    organizer: "Shobdotori Live",
    about:
      "We run concerts for medium and large rooms, with proper sound, clear prices and doors that open on time.",
  },
  indie: {
    organizer: "Pakhir Deshe Gigs",
    about:
      "Small rooms and close listening. We host folk, indie and tribute evenings for people who come for the songs.",
  },
  sports: {
    organizer: "Durjoy Field Days",
    about:
      "We organize match days, fight nights and runs, from the ticket gate to the last whistle.",
  },
};

/** Where the bytes of a poster come from, and the page that shows it. */
const fandango = (slug, file) => ({
  page: `https://www.fandango.com/${slug}/movie-overview`,
  image: `https://images.fandango.com/ImageRenderer/0/0/redesign/static/img/default_poster--dark-mode.png/0/images/masterrepository/Fandango/${slug.match(/\d+$/)[0]}/${file}`,
});
const sony = (page, file) => ({
  page: `https://www.sonypictures.com/movies/${page}`,
  image: `https://www.sonypictures.com/sites/default/files/title-key-art/${file}`,
});
const a24 = (slug, file) => ({
  page: `https://a24films.com/films/${slug}`,
  image: `https://api-asset-production.s3.amazonaws.com/media/images/${file}`,
});
const tickify = (slug, id) => ({
  page: `https://tickify.live/o/tickify/${slug}`,
  image: `https://tickify.live/media/event-picture/${id}.webp`,
});
const quicket = (slug, id) => ({
  page: `https://quicket.me/events/${slug}`,
  image: `https://static.quicket.me/events/thumbnail/${id}_1200.webp`,
});
const wiki = (title) => `https://en.wikipedia.org/wiki/${title}`;

/** One block of seats. Accessible places are at the ends of the front row. */
const block = (name, price, rows, columns, more = {}) => ({
  name,
  price,
  level: "floor",
  beside: false,
  rows,
  columns,
  aisles: columns >= 10 ? [2, columns - 2] : [],
  accessible: ["A1", `A${columns}`],
  blocked: [],
  ...more,
});
const balcony = (name, price, rows, columns) =>
  block(name, price, rows, columns, { level: "balcony", accessible: [] });
/** The three rooms that most films play in. `price` is the place of a ticket type. */
const rooms = {
  small: { room: "cinema", sections: [block("Main", 0, 6, 10)] },
  middle: { room: "cinema", sections: [block("Main", 0, 8, 12)] },
  large: {
    room: "cinema",
    sections: [
      block("Stalls", 0, 12, 20, { aisles: [5, 15] }),
      balcony("Balcony", 1, 5, 20),
    ],
  },
};

const cineplexCity = (hall) => [
  "Star Cineplex, Bashundhara City",
  "Bashundhara City Shopping Complex, Panthapath",
  "Dhaka",
  hall,
];
const cineplexSks = (hall) => [
  "Star Cineplex, SKS Tower",
  "SKS Tower, Mohakhali",
  "Dhaka",
  hall,
];
const cineplexShambhar = (hall) => [
  "Star Cineplex, Shimanto Shambhar",
  "Shimanto Shambhar, Dhanmondi",
  "Dhaka",
  hall,
];
const blockbuster = (hall) => [
  "Blockbuster Cinemas",
  "Level 5, Jamuna Future Park, Ka-244 Pragati Avenue, Kuril",
  "Dhaka",
  hall,
];
const jatra = ["Jatra Biroti", "House 63, Road 17/A, Banani", "Dhaka", ""];
const stadium = ["National Stadium", "Gulistan", "Dhaka", ""];
const expo = (hall) => [
  "Bangladesh-China Friendship Exhibition Center",
  "300 Feet Road, Purbachal",
  "Dhaka",
  hall,
];

const showing =
  "Demo listing for a course project. The film is real and was showing in Dhaka in December 2026; the organizer, showtimes, seats and prices here are made up.";
const screening =
  "Demo listing for a course project. The film is real; the organizer, this screening, its showtimes, seats and prices are made up.";
const madeUp = (what) =>
  `Demo listing for a course project. ${what}; the organizer, date, seats and prices here are made up.`;

/** Days from today for a film's showtimes: many in the first weeks, then fewer. */
const spread = [
  1, 2, 3, 4, 6, 7, 9, 10, 13, 14, 17, 20, 21, 24, 28, 31, 35, 41, 48, 54,
];

/**
 * @typedef {{ starts_at: string; ends_at: string }} Times
 * @typedef {{
 *   key: string; host: string; title: string; description: string; category: string;
 *   poster: { page: string; image: string }; sources: string[]; venue: string[];
 *   sessions: Times[]; past?: Times; tickets: (string | number)[][];
 *   seating?: { room: string; sections: ReturnType<typeof block>[] };
 *   sales: number[]; limit?: number; waitlist?: number;
 *   promo?: { code: string; kind: string; value: number };
 *   reviews?: (string | number)[][];
 * }} RealEvent
 */

/** Every event, with dates counted from `now`. A real date never moves.
 * @param {number} now
 * @returns {RealEvent[]} */
export function realEvents(now) {
  const today = Math.floor((now + 6 * hour) / day);
  const date = (days) =>
    new Date((today + days) * day).toISOString().slice(0, 10);
  const on = (days, time, minutes) => at(date(days), time, minutes);
  /** Up to 20 showtimes. The hours take turns, so that no two days look alike. */
  const showtimes = (minutes, count, hours, opens) =>
    spread
      .slice(0, count)
      .map((days) => days + opens - 1)
      .filter((days) => days <= 56)
      .map((days, i) => on(days, hours[i % hours.length], minutes));
  const film = ({ minutes, count, hours, opens = 1, ...event }) => ({
    category: "movie",
    sessions: showtimes(minutes, count, hours, opens),
    truth: showing,
    ...event,
  });

  return [
    // Films ------------------------------------------------------------------
    film({
      key: "avengers-doomsday",
      host: "reels",
      title: "Avengers: Doomsday",
      about: [
        "The Avengers come back together, and this time the face behind the mask is a familiar one. Robert Downey Jr. returns to Marvel as Victor von Doom, with Anthony and Joe Russo directing.",
        "The cast also brings in Pedro Pascal and Chris Hemsworth, and heroes from several corners of the Marvel films share the screen.",
        "In English. About 2 hours 30 minutes.",
      ],
      poster: fandango(
        "avengers-doomsday-2026-237176",
        "AP_Payoff-DOOM_Vertical_KA-27x40_5077_FIN23_Mech17.jpg",
      ),
      sources: [
        wiki("Avengers:_Doomsday"),
        "https://www.thedailystar.net/life-living/news/how-get-avengers-doomsday-tickets-dhaka-4356561",
      ],
      venue: blockbuster("Hall 1"),
      minutes: 150,
      count: 20,
      hours: ["18:30", "21:30", "15:00"],
      tickets: [["Regular seat", 800]],
      seating: rooms.middle,
      sales: [0.75, 0.05],
    }),
    film({
      key: "dune-part-three",
      host: "reels",
      title: "Dune: Part Three",
      about: [
        "Denis Villeneuve finishes his journey through Frank Herbert's desert world. Paul Atreides has won his war, and now has to live with what was done in his name.",
        "Timothée Chalamet, Zendaya and Jason Momoa return, and Robert Pattinson joins them.",
        "In English. About 2 hours 30 minutes. This listing uses the big hall: sit in the middle of the stalls for the picture, or in the balcony for the price.",
      ],
      poster: fandango(
        "dune-part-three-2026-244800",
        "DUNE3_VERT_STANDOFF_2764x4096_NIRD.jpg",
      ),
      sources: [wiki("Dune:_Part_Three"), "https://www.cineplexbd.com/"],
      venue: cineplexCity("Hall 1"),
      minutes: 150,
      count: 20,
      hours: ["19:00", "15:30", "21:45"],
      tickets: [
        ["Stalls", 650],
        ["Balcony", 450],
      ],
      seating: rooms.large,
      sales: [0.06],
    }),
    film({
      key: "jumanji-open-world",
      host: "reels",
      title: "Jumanji: Open World",
      about: [
        "Dwayne Johnson, Jack Black, Kevin Hart and Karen Gillan are back in a game that has never been good at staying inside its box. Jake Kasdan directs again.",
        "Expect ostriches, arguments and very little personal safety. A good one for a family with children who can read a loading screen.",
        "In English. About 2 hours.",
      ],
      poster: sony(
        "jumanjiopenworld",
        "jumanjiopenworld_onesheet_1400x2100.jpg",
      ),
      sources: [
        wiki("Jumanji:_Open_World"),
        "https://www.thedailystar.net/culture/tv-film/news/jumanji-open-world-hit-star-cineplex-christmas-day-4368581",
      ],
      venue: cineplexSks("Hall 1"),
      minutes: 121,
      count: 18,
      hours: ["16:00", "18:45", "13:15"],
      tickets: [["Regular seat", 500]],
      seating: rooms.middle,
      sales: [0.2],
    }),
    film({
      key: "bonolota-express",
      host: "reels",
      title: "Bonolota Express",
      about: [
        "A foggy winter night, a train, and a compartment full of strangers who all have something to hide. Tanim Noor's film is based on Humayun Ahmed's novel Kichukkhon.",
        "Mosharraf Karim, Chanchal Chowdhury, Sariful Razz and Sabila Nur lead a large cast in a story that moves between dark comedy and real worry.",
        "In Bangla. About 2 hours 33 minutes.",
      ],
      poster: tickify("bonolota-express", "59ace104b51b24ced06979ae6cc677e0"),
      sources: [
        wiki("Bonolota_Express"),
        "https://blockbusterbd.com/",
        "https://tickify.live/o/tickify/bonolota-express",
      ],
      venue: blockbuster("Hall 2"),
      minutes: 153,
      count: 20,
      hours: ["17:00", "20:15", "14:00"],
      tickets: [["Regular seat", 450]],
      seating: rooms.small,
      sales: [0.8, 0.1],
      promo: { code: "KICHUKKHON15", kind: "percent", value: 15 },
    }),
    film({
      key: "delupi",
      host: "reels",
      title: "Delupi",
      about: [
        "A village near Khulna faces the water, and then the people who hope to profit from it. Mohammad Touqir Islam tells it with faces from the region: Chiranjit Biswas, Aditi Roy, Rudra Roy and Zakir Hossain.",
        "The film was shown at the International Film Festival Rotterdam in 2026. It is a quiet film with a stubborn heart.",
        "In Bangla. About 1 hour 36 minutes.",
      ],
      truth: screening,
      poster: tickify("delupi-2", "6fa69062990f341c24abc2ebfc414d47"),
      sources: [
        "https://iffr.com/en/iffr/2026/films/delupi",
        "https://tickify.live/o/tickify/delupi-2",
      ],
      venue: cineplexShambhar("Hall 1"),
      minutes: 96,
      opens: 8,
      count: 8,
      hours: ["18:00", "16:30"],
      tickets: [["Regular seat", 350]],
      seating: rooms.small,
      sales: [0.2],
    }),
    film({
      key: "utshob",
      host: "reels",
      title: "Utshob",
      about: [
        "A bitter old man, one night, and some visitors who know him far too well. Tanim Noor moves A Christmas Carol to Dhaka on the eve of Eid.",
        "Zahid Hasan is the man in question, with Jaya Ahsan, Chanchal Chowdhury and Aupee Karim around him. The poster says it is forbidden to watch it without your family.",
        "In Bangla. About 1 hour 52 minutes.",
      ],
      truth: screening,
      poster: fandango("utshob-2025-240833", "Utshob.jpg"),
      sources: [
        wiki("Utshob"),
        "https://www.fandango.com/utshob-2025-240833/movie-overview",
      ],
      venue: cineplexShambhar("Hall 2"),
      minutes: 112,
      opens: 4,
      count: 10,
      hours: ["19:30", "17:00"],
      tickets: [["Regular seat", 400]],
      seating: rooms.small,
      sales: [0.25],
    }),
    film({
      key: "domm",
      host: "reels",
      title: "Domm: Until the Last Breath",
      about: [
        "A man far from home is taken, and has to find out how long he can hold on. Redoan Rony's survival drama is inspired by true events.",
        "Afran Nisho carries most of the film, with Puja Cherry and Chanchal Chowdhury.",
        "In Bangla. About 2 hours 8 minutes. Some scenes are hard to watch.",
      ],
      truth: screening,
      poster: fandango("domm-until-the-last-breath-2026-245138", "domm.jpg"),
      sources: [
        wiki("Domm_(film)"),
        "https://www.fandango.com/domm-until-the-last-breath-2026-245138/movie-overview",
      ],
      venue: blockbuster("Hall 3"),
      minutes: 128,
      opens: 9,
      count: 12,
      hours: ["20:30", "17:45"],
      tickets: [["Regular seat", 450]],
      seating: rooms.middle,
      sales: [0.08],
    }),
    film({
      key: "borbaad",
      host: "reels",
      title: "Borbaad",
      about: [
        "Shakib Khan as a man who has everything and breaks most of it. Mehedi Hassan Hridoy's action film is loud, long and not at all sorry about it.",
        "With Idhika Paul, Jisshu Sengupta and Misha Sawdagor.",
        "In Bangla. About 2 hours 19 minutes. For adults: there is a lot of violence.",
      ],
      truth: screening,
      poster: fandango("borbaad-2025-240093", "borbaad.jpg"),
      sources: [
        wiki("Borbaad"),
        "https://www.fandango.com/borbaad-2025-240093/movie-overview",
      ],
      venue: blockbuster("Hall 4"),
      minutes: 139,
      opens: 9,
      count: 10,
      hours: ["21:00", "18:00"],
      tickets: [["Regular seat", 450]],
      seating: rooms.middle,
      sales: [0.1],
    }),
    film({
      key: "king",
      host: "reels",
      title: "King",
      about: [
        "Shah Rukh Khan leads Siddharth Anand's action film, with Suhana Khan and Abhishek Bachchan beside him. It opened around the world on 24 December 2026.",
        "In Hindi. About 3 hours 17 minutes, so eat before you come.",
      ],
      truth: screening,
      poster: fandango("king-2026-248678", "KING%20-%2027x40.jpg"),
      sources: [
        wiki("King_(2026_film)"),
        "https://www.fandango.com/king-2026-248678/movie-overview",
      ],
      venue: cineplexCity("Hall 2"),
      minutes: 197,
      opens: 2,
      count: 16,
      hours: ["18:00", "14:00"],
      tickets: [["Regular seat", 600]],
      seating: rooms.middle,
      sales: [0.2],
    }),
    film({
      key: "spider-man-brand-new-day",
      host: "reels",
      title: "Spider-Man: Brand New Day",
      about: [
        "Nobody remembers Peter Parker, which makes it easier to be Spider-Man and harder to be anything else. Tom Holland returns, with Zendaya and Sadie Sink. Destin Daniel Cretton directs.",
        "In English. About 2 hours 25 minutes.",
      ],
      truth: screening,
      poster: sony(
        "spidermanbrandnewday",
        "spidermanbrandnewday_onesheet_1400x2100_1.jpg",
      ),
      sources: [
        wiki("Spider-Man:_Brand_New_Day"),
        "https://www.sonypictures.com/movies/spidermanbrandnewday",
      ],
      venue: cineplexSks("Hall 2"),
      minutes: 145,
      opens: 8,
      count: 12,
      hours: ["17:30", "20:30"],
      tickets: [["Regular seat", 500]],
      seating: rooms.middle,
      sales: [0.12],
    }),
    film({
      key: "project-hail-mary",
      host: "matinee",
      title: "Project Hail Mary",
      about: [
        "A science teacher wakes up on a spaceship, a very long way from school, and cannot remember why. Ryan Gosling plays him, with Sandra Hüller as the woman who put him there.",
        "Phil Lord and Christopher Miller made the film from Andy Weir's novel. It is as much about friendship as about physics.",
        "In English. About 2 hours 36 minutes.",
      ],
      truth: screening,
      poster: fandango(
        "project-hail-mary-2026-243816",
        "2765x4096_Theatrical-Rerelease_AW_PHM.jpg",
      ),
      sources: [
        wiki("Project_Hail_Mary_(film)"),
        "https://www.fandango.com/project-hail-mary-2026-243816/movie-overview",
      ],
      venue: cineplexCity("Hall 3"),
      minutes: 156,
      opens: 10,
      count: 8,
      hours: ["19:15", "16:00"],
      tickets: [["Regular seat", 500]],
      seating: rooms.small,
      sales: [0.2],
    }),
    film({
      key: "the-odyssey",
      host: "matinee",
      title: "The Odyssey",
      about: [
        "The oldest story about trying to get home, on the largest scale that Christopher Nolan could find. Matt Damon is Odysseus, with Tom Holland, Anne Hathaway and Zendaya.",
        "In English. About 2 hours 53 minutes. We use the hall with the balcony, because this film wants height.",
      ],
      truth: screening,
      poster: {
        page: "https://www.universalpictures.com/movies/the-odyssey",
        image:
          "https://dx35vtwkllhj9.cloudfront.net/universalstudios/the-odyssey/images/regions/us/onesheet.jpg",
      },
      sources: [
        wiki("The_Odyssey_(2026_film)"),
        "https://www.universalpictures.com/movies/the-odyssey",
      ],
      venue: cineplexSks("Hall 3"),
      minutes: 173,
      opens: 12,
      count: 8,
      hours: ["18:45", "15:00"],
      tickets: [
        ["Stalls", 600],
        ["Balcony", 400],
      ],
      seating: rooms.large,
      sales: [0.02],
    }),
    film({
      key: "spider-verse",
      host: "matinee",
      title: "Spider-Man: Into the Spider-Verse",
      about: [
        "Miles Morales is a Brooklyn teenager with new powers and no idea what to do with them. Then other Spider-People start to arrive. The film won the Academy Award for best animated feature.",
        "Directed by Bob Persichetti, Peter Ramsey and Rodney Rothman, with the voices of Shameik Moore, Jake Johnson and Hailee Steinfeld.",
        "In English. About 1 hour 57 minutes.",
      ],
      truth: screening,
      poster: sony(
        "spidermanintothespiderverse",
        "spidermanintothespiderverse_onesheet_1400x2100_2026.jpg",
      ),
      sources: [
        wiki("Spider-Man:_Into_the_Spider-Verse"),
        "https://www.sonypictures.com/movies/spidermanintothespiderverse",
      ],
      venue: cineplexShambhar("Hall 3"),
      minutes: 117,
      opens: 8,
      count: 6,
      hours: ["11:00", "15:30"],
      tickets: [["Regular seat", 350]],
      seating: rooms.small,
      sales: [0.2],
    }),
    film({
      key: "past-lives",
      host: "matinee",
      title: "Past Lives",
      about: [
        "Two childhood friends from Seoul meet again in New York, more than twenty years later, for one week. Celine Song's first film says very little out loud, and you will hear all of it.",
        "With Greta Lee, Teo Yoo and John Magaro.",
        "In Korean and English, with English subtitles. About 1 hour 46 minutes.",
      ],
      truth: screening,
      poster: a24("past-lives", "past-lives.jpg"),
      sources: [
        wiki("Past_Lives_(film)"),
        "https://a24films.com/films/past-lives",
      ],
      venue: cineplexCity("Hall 4"),
      minutes: 106,
      opens: 14,
      count: 5,
      hours: ["20:00", "18:15"],
      tickets: [["Regular seat", 350]],
      seating: rooms.small,
      sales: [0.15],
    }),
    film({
      key: "whiplash",
      host: "matinee",
      title: "Whiplash",
      about: [
        "A young drummer wants to be one of the greats. His teacher thinks that kindness is what stops people. Damien Chazelle turns music practice into a thriller.",
        "With Miles Teller, and J.K. Simmons in the part that won him an Academy Award.",
        "In English. About 1 hour 46 minutes. We play it loud.",
      ],
      truth: screening,
      poster: sony("whiplash", "whiplash_onesheet_1400x2100_0.jpg"),
      sources: [
        wiki("Whiplash_(2014_film)"),
        "https://www.sonypictures.com/movies/whiplash",
      ],
      venue: cineplexCity("Hall 5"),
      minutes: 106,
      opens: 10,
      count: 4,
      hours: ["21:15"],
      tickets: [["Regular seat", 350]],
      seating: rooms.small,
      sales: [0.75],
    }),
    film({
      key: "crouching-tiger",
      host: "matinee",
      title: "Crouching Tiger, Hidden Dragon",
      about: [
        "A stolen sword, a promise kept for too long, and a fight in the tops of a bamboo forest. Ang Lee's film is a love story that happens to fly.",
        "With Chow Yun-fat, Michelle Yeoh and Zhang Ziyi.",
        "In Mandarin, with English subtitles. About 2 hours.",
      ],
      truth: screening,
      poster: sony(
        "crouchingtigerhiddendragon",
        "crouchingtiger_onesheet_1400x2100_pg13.jpg",
      ),
      sources: [
        wiki("Crouching_Tiger,_Hidden_Dragon"),
        "https://www.sonypictures.com/movies/crouchingtigerhiddendragon",
      ],
      venue: cineplexShambhar("Hall 4"),
      minutes: 120,
      opens: 16,
      count: 4,
      hours: ["17:30"],
      tickets: [["Regular seat", 350]],
      seating: rooms.small,
      sales: [0.07],
    }),

    // Concerts and shows that are over. They are booked and checked in on a later
    // date first, and then move to the evening on which they really took place.
    {
      key: "hok-kolorob",
      host: "live",
      title: "Hok Kolorob: Arnob and Friends",
      category: "concert",
      about: [
        "Twenty years after the album Hok Kolorob, Arnob brought its songs back with friends on the stage of the Ruposhi Bangla Ballroom.",
        "Sunidhi Nayak, Masha Islam and Ahmed Hasan Sunny joined the evening. It was a long evening, and all of it was indoors.",
      ],
      truth:
        "Demo listing for a course project. This concert took place on 27 November 2026 at InterContinental Dhaka; the organizer, seats, prices, bookings and reviews here are made up.",
      poster: tickify("hok-kolorob", "fc0856a0ce8b86a02e0ddec673065ec6"),
      sources: [
        "https://www.thedailystar.net/culture/music/news/arnob-celebrate-20-years-hok-kolorob-special-concert-4325126",
        "https://www.dhakatribune.com/showtime/425229/arnob-marks-20-years-of-%E2%80%98hok-kolorob%E2%80%99-with-dhaka",
      ],
      venue: [
        "InterContinental Dhaka",
        "1 Minto Road",
        "Dhaka",
        "Ruposhi Bangla Ballroom",
      ],
      past: at("2026-11-27", "17:00", 300),
      sessions: [on(50, "17:00", 300)],
      tickets: [
        ["Front rows", 3500],
        ["Ballroom", 2000],
      ],
      seating: {
        room: "concert",
        sections: [
          block("Front", 0, 2, 12, { aisles: [6] }),
          block("Ballroom", 1, 4, 12, { aisles: [6], accessible: [] }),
        ],
      },
      sales: [0.7],
      reviews: [
        [
          5,
          "I grew up with this album and did not expect to cry at the third song. The sound was clean even at the back, and you could hear every word.",
        ],
        [
          5,
          "অসাধারণ একটা সন্ধ্যা। পুরো হলঘর একসঙ্গে গাইছিল, আর সাউন্ড ছিল একদম পরিষ্কার।",
        ],
        [
          4,
          "Beautiful evening and comfortable seats. The queue at the door was long, so come early if there is a next time.",
        ],
        [
          3,
          "গান খুব ভালো লেগেছে, তবে শুরু হতে দেরি হয়েছে আর পেছনের সারি থেকে মঞ্চ একটু দূরে।",
        ],
        [
          5,
          "My mother and I both knew the words. That does not happen often. Good lights, warm room.",
        ],
      ],
    },
    {
      key: "otilia",
      host: "live",
      title: "Otilia Returns: Bilionera Live in Dhaka",
      category: "concert",
      about: [
        "The Romanian singer Otilia came back to Dhaka with Bilionera and her other dance hits, for one night at Courtside.",
        "Fuad Al Muqtadir shared the bill. The evening was in the open air, so people came with jackets and went home without a voice.",
      ],
      truth:
        "Demo listing for a course project. This concert took place on 27 November 2026 at Courtside, Madani Avenue; the organizer, places, bookings and reviews here are made up.",
      poster: tickify(
        "otilia-returns-bilionera",
        "3d66919e5a19aefa4fd1c982f9e45bd7",
      ),
      sources: [
        "https://www.tbsnews.net/splash/bilionera-singer-otilia-dhaka-concert-tomorrow-1614841",
        "https://glive24.com/otilia-lights-up-dhaka-with-energetic-musical-comeback/",
      ],
      venue: ["Courtside", "100 Feet, Madani Avenue", "Dhaka", ""],
      past: at("2026-11-27", "18:00", 240),
      sessions: [on(51, "18:00", 240)],
      tickets: [
        ["Regular", 1500, 40],
        ["Premium", 4000, 12],
        ["VIP", 8000, 6],
      ],
      sales: [0.7],
      reviews: [
        [
          4,
          "Pure fun from the first song. The open air helped, and the bass was strong without hurting anybody.",
        ],
        [5, "নাচতে নাচতে পা ব্যথা হয়ে গেছে! আলো আর সাউন্ড দুটোই দারুণ ছিল।"],
        [
          3,
          "Great music, but the regular area got crowded near the front, and it was hard to find water.",
        ],
        [
          4,
          "We came for one song and stayed for all of them. Entry with the QR code took ten seconds.",
        ],
      ],
    },
    {
      key: "gitanjali",
      host: "indie",
      title: "The Story of Gitanjali",
      category: "concert",
      about: [
        "How a small book of songs travelled from Bengal to the Nobel Prize of 1913, told through music, words and poems.",
        "Azizur Rahman Tuhin and Shemonty Monjari sang and told the story in an art space with room for a small audience.",
      ],
      truth:
        "Demo listing for a course project. This evening took place on 4 December 2026 at Batighar Art Space, Banani; the organizer, seats, bookings and reviews here are made up.",
      poster: quicket("ds-gitanjali", 1654),
      sources: [
        "https://quicket.me/events/ds-gitanjali",
        "https://oazis.app/en/event/the-story-of-gitanjali",
        "https://bengalfoundation.org/portfolio/azizur-rahman-tuhin/",
      ],
      venue: ["Batighar Art Space", "House 63, Road 17/A, Banani", "Dhaka", ""],
      past: at("2026-12-04", "18:00", 180),
      sessions: [on(52, "18:00", 180)],
      tickets: [["General admission", 1000]],
      seating: {
        room: "auditorium",
        sections: [block("Main", 0, 5, 8, { aisles: [4] })],
      },
      sales: [0.86],
      reviews: [
        [
          5,
          "No loudspeakers in your face, just two voices and a room that listened. I learned a lot too.",
        ],
        [
          5,
          "এত কাছ থেকে গান শোনার সুযোগ খুব কম পাই। গল্প আর গানের মিশেলটা মনে থাকবে।",
        ],
        [
          4,
          "Lovely idea and a lovely place. The chairs get hard after two hours, so bring a scarf to sit on.",
        ],
      ],
    },
    {
      key: "ba-gaan",
      host: "indie",
      title: "Ba.Gaan by Kaaktaal",
      category: "concert",
      about: [
        "Not quite a concert and not quite a play. Kaaktaal built an evening from their own songs, about an abandoned garden and the people who should have looked after it.",
        "One man, a guitar, a piano that answers back, and some 25 songs between light and shadow.",
      ],
      truth:
        "Demo listing for a course project. This show took place on 19 December 2026 at the National Library Auditorium; the organizer, seating plan, bookings and reviews here are made up.",
      poster: tickify("a-kaaktaal-emprise", "883b4be1241c4fa108633d342b2273b2"),
      sources: [
        "https://www.tbsnews.net/splash/kaaktaal-stage-musical-play-bagaan-1636711",
        "https://www.thedailystar.net/culture/entertainment/news/music-theatre-and-film-across-the-capital-weekend-4363921",
      ],
      venue: ["National Library Auditorium", "Agargaon", "Dhaka", ""],
      past: at("2026-12-19", "17:30", 180),
      sessions: [on(53, "17:30", 180)],
      tickets: [
        ["Middle seat", 900],
        ["Side seat", 750],
      ],
      seating: {
        room: "auditorium",
        sections: [
          block("Left", 1, 6, 5, { accessible: [] }),
          block("Middle", 0, 6, 8, { beside: true, aisles: [] }),
          block("Right", 1, 6, 5, { beside: true, accessible: [] }),
        ],
      },
      sales: [0.4],
      reviews: [
        [
          5,
          "The lights did half of the storytelling. I went home and did not want to talk for an hour.",
        ],
        [5, "আলো, শব্দ আর নীরবতা, তিনটাই সমান সুন্দর ছিল। আবার হলে আবার যাব।"],
        [
          4,
          "Very good sound for that hall. From the side seats the piano was half hidden.",
        ],
        [
          3,
          "The first half was slow for me, but the last four songs were worth the trip across town.",
        ],
        [5, "মাঝের সারিতে বসেছিলাম, মনে হচ্ছিল গানগুলো আমাকেই শোনানো হচ্ছে।"],
        [
          4,
          "Started on time, clear signs, friendly people at the door. More evenings like this, please.",
        ],
      ],
    },
    {
      key: "nripoti",
      host: "stage",
      title: "নৃপতি",
      category: "other",
      about: [
        "Nripoti is a play by Humayun Ahmed about a ruler who does as he likes, and a people who slowly notice. Badruddoza directed this production for the theatre group Nandonik.",
        "It is a satire with a crown on: funny for as long as you do not think about it, and then not funny at all. In Bangla.",
      ],
      truth:
        "Demo listing for a course project. This performance took place on 7 December 2026 at the National Theatre Hall; the organizer, seats, prices, bookings and reviews here are made up.",
      poster: tickify(
        "nripoti-noya-manush",
        "6118860ae0be2f5f461a0db112e84bb3",
      ),
      sources: [
        "https://www.thedailystar.net/culture/entertainment/news/humayun-ahmeds-nripoti-be-staged-bangladesh-natya-utsab-4327086",
        "https://tob.news/nripoti-humayun-ahmeds-first-stage-play-returns-to-the-theatre/",
      ],
      venue: [
        "Bangladesh Shilpakala Academy",
        "Segunbagicha",
        "Dhaka",
        "National Theatre Hall",
      ],
      past: at("2026-12-07", "18:00", 90),
      sessions: [on(54, "18:00", 90)],
      tickets: [
        ["Stalls", 500],
        ["Balcony", 300],
      ],
      seating: {
        room: "auditorium",
        sections: [
          block("Stalls", 0, 12, 18, { aisles: [4, 14] }),
          balcony("Balcony", 1, 4, 18),
        ],
      },
      sales: [0.1],
      reviews: [
        [
          5,
          "মঞ্চসজ্জা আর আলো চোখে লেগে আছে। নাটকটা হাসাতে হাসাতে চুপ করিয়ে দেয়।",
        ],
        [
          4,
          "Sharp and short. From the balcony you see the whole stage, but some lines were hard to hear.",
        ],
        [
          4,
          "The hall was half empty, which is a pity. Good seats, good view, and a story that stays with you.",
        ],
      ],
    },

    // Concerts ---------------------------------------------------------------
    {
      key: "rooh-e-sukoon",
      host: "live",
      title: "Rooh-e-Sukoon: Fana, The Sufi Band",
      category: "concert",
      about: [
        "An evening of qawwali and Sufi rhythms beside a rooftop pool, with Fana, The Sufi Band. Harmonium, hand claps and the winter sky.",
        "There is a small bazaar with attar, books and tea before the music starts, and a corner for children, so families can stay for the whole mehfil.",
      ],
      truth:
        "Demo listing for a course project. The concert, its date (8 January 2027), venue and prices are real; the organizer and the number of places here are made up, and a ticket from this site does not let you in.",
      poster: tickify("rooh-e-sukoon", "d7e6564c7a0e13b4959de144d8ae339f"),
      sources: [
        "https://tickify.live/o/tickify/rooh-e-sukoon",
        "https://oazis.app/en/event/rooh-e-sukoon",
      ],
      venue: [
        "Golden Tulip The Grandmark",
        "Road 7, Block H, Banani",
        "Dhaka",
        "Poolside rooftop",
      ],
      sessions: [at("2027-01-08", "16:00", 360)],
      tickets: [
        ["Regular", 999, 36],
        ["VIP", 1299, 10],
      ],
      sales: [0.78],
    },
    {
      key: "atif-aslam",
      host: "live",
      title: "Atif Aslam Live in Nepal",
      category: "concert",
      about: [
        "Atif Aslam, on an open stadium ground in Itahari, in the east of Nepal. Twenty years of songs that half of South Asia knows by heart.",
        "Standing places are in front of the stage. Take a warm jacket, because the evenings are cold there in winter.",
      ],
      truth: madeUp(
        "This concert took place on 19 December 2026 at Itahari Stadium",
      ),
      poster: tickify(
        "atif-aslam-live-in-concert-itahari",
        "d1090e396595076af1178c7940369bb9",
      ),
      sources: [
        "https://kathmandupost.com/art-culture/2026/12/18/atif-aslam-arrives-in-kathmandu-ahead-of-itahari-concert",
        "https://thehimalayantimes.com/entertainment/atif-aslam-arrives-in-kathmandu-ahead-of-itahari-concert",
      ],
      venue: ["Itahari Stadium", "Itahari, Sunsari, Nepal", "Itahari", ""],
      sessions: [on(27, "18:00", 210)],
      tickets: [
        ["Standing", 1500, 300],
        ["Front of stage", 4000, 60],
      ],
      sales: [0.04],
    },
    {
      key: "rock-by-night",
      host: "live",
      title: "Generations on Wheels: Rock by Night",
      category: "concert",
      about: [
        "When the engines stop, the amplifiers start. Two nights of Bangladeshi rock at the motor festival in Purbachal.",
        "First night: Artcell, Cryptic Fate and Nemesis. Second night: Karnival, AvoidRafa, and Fuad and Friends.",
      ],
      truth: madeUp("These two nights took place on 11 and 12 December 2026"),
      poster: tickify(
        "generations-on-wheels-2026",
        "f8ab6bb561490906d9232399d49068c5",
      ),
      sources: [
        "https://www.tbsnews.net/features/wheels/generations-wheels-2026-festival-every-generation-petrolheads-1631531",
        "https://shell-gow.rkpl.com.bd/",
      ],
      venue: expo("Main stage"),
      sessions: [on(20, "18:00", 270), on(21, "18:00", 270)],
      tickets: [["Entry for one night", 500, 40]],
      sales: [0.8, 0.2],
    },
    {
      key: "stop-making-sense",
      host: "live",
      title: "Stop Making Sense: Talking Heads on the Big Screen",
      category: "concert",
      about: [
        "One man walks on with a guitar and a cassette player. By the end the stage is full, and the suit is enormous. Many people call this the best concert film ever made.",
        "Jonathan Demme filmed Talking Heads at the Pantages Theatre in Hollywood in December 1983. This is a film of the concert, not the band in person.",
        "About 1 hour 28 minutes. Dancing in the aisles is allowed.",
      ],
      truth: madeUp("The concert film of 1984 is real"),
      poster: a24(
        "stop-making-sense",
        "theatrical_poster_Stop_Making_Sense.jpg",
      ),
      sources: [
        wiki("Stop_Making_Sense"),
        "https://a24films.com/films/stop-making-sense",
      ],
      venue: cineplexSks("Hall 4"),
      sessions: [on(12, "20:30", 88)],
      tickets: [["Regular seat", 400]],
      seating: rooms.small,
      sales: [0.15],
    },
    {
      key: "wishlist-originals",
      host: "indie",
      title: "Wishlist Originals Live",
      category: "concert",
      about: [
        "The band Wishlist plays songs of its own that most people have not heard yet, up close, at Jatra Biroti.",
        "Guests come and go through the evening: Alex & The Monsters, Iyman & Wrivu, Labonya and Adon.",
      ],
      truth: madeUp("This concert took place on 18 December 2026"),
      poster: tickify(
        "wishlist-originals-live-7842e2eeefb520b0",
        "5676313e83400badabc4f5d69f4f9200",
      ),
      sources: [
        "https://tickify.live/o/tickify/wishlist-originals-live-7842e2eeefb520b0",
        "https://www.thedailystar.net/culture/entertainment/news/music-theatre-and-film-across-the-capital-weekend-4363921",
      ],
      venue: jatra,
      sessions: [on(8, "18:30", 180)],
      tickets: [["General admission", 500, 36]],
      sales: [1],
      waitlist: 4,
    },
    {
      key: "ghore-pherar-gaan",
      host: "indie",
      title: "Ghore Pherar Gaan",
      category: "concert",
      about: [
        "A tribute to Mohiner Ghoraguli, the Kolkata band whose songs found their listeners a generation late and never let them go.",
        "Tapesh Chakraborty and Aseer Arman sing. The name means songs for going home.",
      ],
      truth: madeUp("This concert took place on 18 December 2026"),
      poster: tickify(
        "in-the-zone-presents-ghore-pherar-gaan",
        "91d085ab7fbdf67b71840866d689ce58",
      ),
      sources: [
        "https://www.tbsnews.net/splash/around-town-events-happening-dhaka-1636151",
        "https://www.thedailystar.net/culture/entertainment/news/music-theatre-and-film-across-the-capital-weekend-4363921",
      ],
      venue: ["Backyard Bistro", "Tejgaon", "Dhaka", ""],
      sessions: [on(15, "18:00", 240)],
      tickets: [["General admission", 700, 80]],
      sales: [0.15],
      promo: { code: "GHORE100", kind: "fixed", value: 10_000 },
    },
    {
      key: "kotha-diya",
      host: "indie",
      title: "কথা দিয়া যাও রে বন্ধু আসিবায়",
      category: "concert",
      about: [
        "Songs of Baul Abdur Rahman, from the wetlands of Bhati Bangla, in his own words and melodies.",
        "Kotha Diya Jao Re Bondhu Ashibay means: give me your word, friend, that you will come. This listing is for people who like to hear the words as much as the tune.",
      ],
      truth: madeUp("This evening took place on 4 December 2026"),
      poster: tickify("kotha-diya-jaore", "07523bac00ac729aac3dd112bb403be6"),
      sources: [
        "https://tickify.live/o/tickify/kotha-diya-jaore",
        // Its list of the day's news announces the evening.
        "https://www.newagebd.net/post/country/324695/1416-candidates-appointed-to-46th-bcs-cadres",
      ],
      venue: jatra,
      sessions: [on(26, "18:00", 240)],
      tickets: [["General admission", 500, 70]],
      sales: [0.1],
    },
    {
      key: "dhaka-socials",
      host: "live",
      title: "Dhaka Socials: The Autumn Fest",
      category: "concert",
      about: [
        "Music, art, food and workshops on one ground, with concerts in the evening. Pritom Hasan and Blue Jeans were among the names of the 2026 edition.",
        "One ticket is good for one day. Come in the afternoon for the stalls, and stay for the stage.",
      ],
      truth: madeUp(
        "The festival took place at the end of October 2026 at Gulshan Shooting Club",
      ),
      poster: tickify(
        "dhaka-socials-the-autumn-fest-2026",
        "ad76d8e2a89f9a80beb26229b44d7d9c",
      ),
      sources: [
        "https://www.dailywaadaa.com/entertainment/2026/10/17/pritom-hasan-kaaktaal-set-for-dhaka-socials-autumn-fest",
        "https://getmyticket.live/e/dhaka-socials-the-autumn-fest-2026",
      ],
      venue: ["Gulshan Shooting Club", "Gulshan", "Dhaka", ""],
      sessions: [on(33, "15:00", 420), on(34, "15:00", 420)],
      tickets: [
        ["Day ticket", 800, 200],
        ["Day ticket for students", 500, 60],
      ],
      sales: [0.03],
    },

    // Theatre, comedy and shows -----------------------------------------------
    {
      key: "dohai-ma-bonbibi",
      host: "stage",
      title: "Dohai Ma Bonbibi",
      category: "other",
      about: [
        "Bonbibi watches over the people who go into the Sundarbans for honey, fish and wood. Folklore Expedition Bangladesh reads her old verse tale again, through the eyes of women.",
        "The evening mixes reading, storytelling and talk. The group's book of research on Bonbibi is on sale at the door. In Bangla.",
      ],
      truth:
        "Demo listing for a course project. The show, its date (15 January 2027), venue and prices are real; the organizer and the number of places here are made up, and a ticket from this site does not let you in.",
      poster: tickify("dohai-ma-bonbibi", "93145b9d8d39ec3a6126a31560612236"),
      sources: [
        "https://tickify.live/o/tickify/dohai-ma-bonbibi",
        "https://www.thedailystar.net/books-literature/news/bon-bibi-reimagined-feminist-tale-sundarbans-3931571",
      ],
      venue: jatra,
      sessions: [at("2027-01-15", "18:00", 240)],
      tickets: [
        ["Early bird", 750, 25, at("2027-01-04", "23:59", 0).starts_at],
        ["Regular", 850, 45],
      ],
      sales: [0.2],
    },
    {
      key: "pake-bipake",
      host: "stage",
      title: "পাকে বিপাকে",
      category: "other",
      about: [
        "Pake Bipake is a play by Manoj Mitra, and the 43rd production of Padatik Natya Sangsad. Sanjib Kumar Dey directs.",
        "On a moonless night a simple man runs towards a lantern for help, and tells a silent stranger what he thinks of the landlord. In Bangla.",
      ],
      truth: madeUp("This performance took place on 21 December 2026"),
      poster: tickify("pake-bipake", "eb04426dfdbf905890223ddb4ff61c46"),
      sources: [
        "https://www.bssnews.net/news/386491",
        "https://tickify.live/o/tickify/pake-bipake",
      ],
      venue: [
        "Bangladesh Shilpakala Academy",
        "Segunbagicha",
        "Dhaka",
        "Studio Theatre Hall",
      ],
      sessions: [on(11, "19:00", 100), on(18, "19:00", 100)],
      tickets: [["Studio seat", 300]],
      seating: {
        room: "auditorium",
        sections: [block("Main", 0, 6, 12, { aisles: [6] })],
      },
      sales: [0.2],
    },
    {
      key: "laughs-in-luxury",
      host: "stage",
      title: "Laughs in Luxury 4.0",
      category: "comedy",
      about: [
        "Stand-up in a hotel ballroom, with dinner. Amin Hannan and K. Jubayer take the microphone, and then the band Blue Jeans takes over.",
        "You sit in rows for the comedy. The first row is for brave people.",
      ],
      truth: madeUp(
        "This show took place on 3 December 2026 at Crowne Plaza Dhaka Gulshan",
      ),
      poster: tickify("laughs-in-luxury", "f81b901a051286fb0db115fc61add8c7"),
      sources: [
        "https://ibtbd.net/crowne-plaza-presents-laughs-in-luxury",
        "https://oazis.app/en/event/laughs-in-luxury-4-0",
      ],
      venue: ["Crowne Plaza Dhaka Gulshan", "Gulshan", "Dhaka", "Ballroom"],
      sessions: [on(16, "19:00", 180)],
      tickets: [["Dinner and show", 1500]],
      seating: {
        room: "comedy",
        sections: [block("Main", 0, 5, 10, { aisles: [5] })],
      },
      sales: [0.8],
    },
    {
      key: "hadestown",
      host: "stage",
      title: "Hadestown: The Musical (filmed on stage)",
      category: "other",
      about: [
        "Orpheus walks down to the underworld for Eurydice, with a trombone behind him. Anaïs Mitchell's musical was filmed on stage at the Lyric Theatre in London in 2025.",
        "Five leads of the first Broadway cast came back for it, among them Reeve Carney, Eva Noblezada and André De Shields. Brett Sullivan directed the film.",
        "In English. About 2 hours 21 minutes. This is a film of the show, not the cast in person.",
      ],
      truth: madeUp("The filmed show is real"),
      poster: fandango(
        "hadestown-the-musical-2026-245859",
        "Hadestown_Poster_1.jpg",
      ),
      sources: [
        wiki("Hadestown:_The_Musical"),
        "https://playbill.com/article/watch-wait-for-me-from-hadestown-stage-film-arriving-in-cinemas-july-24",
      ],
      venue: cineplexSks("Hall 5"),
      sessions: [on(5, "18:30", 141), on(19, "18:30", 141)],
      tickets: [
        ["Stalls", 700],
        ["Balcony", 500],
      ],
      seating: rooms.large,
      sales: [0.04],
    },
    {
      key: "merrily-we-roll-along",
      host: "stage",
      title: "Merrily We Roll Along (filmed on stage)",
      category: "other",
      about: [
        "Three friends, told backwards: it starts when they no longer speak, and ends on the night when they met. The songs are by Stephen Sondheim.",
        "Jonathan Groff, Daniel Radcliffe and Lindsay Mendez lead Maria Friedman's Broadway production, filmed with an audience.",
        "In English. About 2 hours 30 minutes. This is a film of the show, not the cast in person.",
      ],
      truth: madeUp("The filmed show is real"),
      poster: fandango(
        "merrily-we-roll-along-2025-242385",
        "SONY-MWMI-08_FathomExhibitorAssets_TicketingThumbnailGeneral_1000x1480_jpg.jpg",
      ),
      sources: [
        "https://www.npr.org/2025/11/27/nx-s1-5621876/merrily-we-roll-along-from-flop-to-hit",
        "https://www.fathomentertainment.com/news/11531-2/",
      ],
      venue: cineplexSks("Hall 6"),
      sessions: [on(22, "18:00", 150)],
      tickets: [["Regular seat", 600]],
      seating: rooms.small,
      sales: [0.1],
    },

    // Sports -----------------------------------------------------------------
    {
      key: "saff-opening",
      host: "sports",
      title: "SAFF Championship: Bhutan v Bangladesh, Pakistan v India",
      category: "sports",
      about: [
        "Two football matches with one ticket, from the first day of the SAFF Championship 2026. Bangladesh met Bhutan in front of a home crowd, and India played Pakistan.",
        "Your seat is numbered. The West stand costs more than the East stand, and the pitch is the same size from both.",
      ],
      truth: madeUp("These matches were played on 5 November 2026"),
      poster: tickify(
        "saff-2026-matchday-1",
        "7ea396e8b62105a01dc0260ba763a951",
      ),
      sources: [
        wiki("2026_SAFF_Championship"),
        "https://tickify.live/o/tickify/saff-2026-matchday-1",
      ],
      venue: stadium,
      sessions: [on(29, "15:00", 420)],
      tickets: [
        ["West stand", 800],
        ["East stand", 400],
      ],
      seating: {
        room: "sports",
        sections: [
          block("West A", 0, 10, 15, { aisles: [] }),
          block("West B", 0, 10, 15, { beside: true, aisles: [] }),
          block("East A", 1, 10, 15, { aisles: [], accessible: [] }),
          block("East B", 1, 10, 15, {
            beside: true,
            aisles: [],
            accessible: [],
          }),
        ],
      },
      sales: [0.02],
    },
    {
      key: "saff-semi-finals",
      host: "sports",
      title: "SAFF Championship: Both Semi-Finals",
      category: "sports",
      about: [
        "India against Bhutan, then Pakistan against Bangladesh: two semi-finals of the SAFF Championship 2026 on one evening.",
        "Both were decided by a single goal. One ticket is good for both matches.",
      ],
      truth: madeUp("These matches were played on 14 November 2026"),
      poster: tickify(
        "saff-2026-semi-finals",
        "0f1ee033c232ed1f2a3fbdd0d70d3131",
      ),
      sources: [
        wiki("2026_SAFF_Championship"),
        "https://www.olympics.com/en/news/saff-championship-2026-football-india-vs-bhutan-semi-final-match-report",
      ],
      venue: stadium,
      sessions: [on(37, "15:00", 450)],
      tickets: [
        ["West stand", 1000, 150],
        ["East stand", 500, 250],
      ],
      sales: [0.03],
    },
    {
      key: "saff-final",
      host: "sports",
      title: "SAFF Championship Final: India v Pakistan",
      category: "sports",
      about: [
        "The last match of the SAFF Championship 2026, under the lights of the National Stadium. India beat Pakistan 2-1.",
        "Gates open ninety minutes before the kick-off. Flags are welcome, drums stay outside.",
      ],
      truth: madeUp("The final was played on 17 November 2026"),
      poster: tickify("saff-2026-final", "aa69f95c4acf55261f05d2472afdc1ed"),
      sources: [
        wiki("2026_SAFF_Championship"),
        "https://www.olympics.com/en/news/saff-championship-2026-football-final-india-vs-pakistan-result-report-score",
      ],
      venue: stadium,
      sessions: [on(40, "20:00", 150)],
      tickets: [
        ["West stand", 1500, 60],
        ["East stand", 700, 90],
      ],
      sales: [0.1],
    },
    {
      key: "khar-14",
      host: "sports",
      title: "KHAR 14: MMA Fight Night",
      category: "sports",
      about: [
        "Eight mixed martial arts bouts in one evening, and live rock music on the same night. KHAR is a fight series from Dhaka with fighters from gyms across the country.",
        "You choose your own seat inside the area on your ticket, so early guests sit closest to the cage.",
      ],
      truth: madeUp("This fight night took place on 18 December 2026"),
      poster: quicket("khar-14", 1657),
      sources: [
        "https://www.thedailystar.net/culture/entertainment/news/more-fight-night-inside-khars-bid-build-bangladeshs-mma-movement-4240021",
        "https://oazis.app/en/event/khar-14",
      ],
      venue: ["Australian International School", "300 Feet Road", "Dhaka", ""],
      sessions: [on(25, "17:30", 300)],
      tickets: [
        ["Gallery", 300, 40],
        ["Cage side", 700, 12],
      ],
      sales: [0.7],
      promo: { code: "ROUND1", kind: "percent", value: 10 },
    },
    {
      key: "half-marathon",
      host: "sports",
      title: "University of Scholars Half Marathon, Season 1",
      category: "sports",
      about: [
        "A run around the water at Hatirjheel, before the city wakes up. Choose 21.1 km or 7.5 km. The race village is at the amphitheatre.",
        "Runners get a chip for the time, a jersey, a medal and breakfast.",
      ],
      truth:
        "Demo listing for a course project. The race, its date (23 January 2027), venue and prices are real; the organizer and the number of places here are made up, and a ticket from this site does not let you start.",
      poster: tickify(
        "university-of-scholars-half-marathon-season-1",
        "76899121508164a94734df24ea30cf4a",
      ),
      sources: [
        "https://tickify.live/o/tickify/university-of-scholars-half-marathon-season-1",
        "https://allevents.in/dhaka/running",
      ],
      venue: ["Hatirjheel Amphitheatre", "Hatirjheel", "Dhaka", ""],
      sessions: [at("2027-01-23", "04:30", 390)],
      tickets: [
        ["Half marathon, 21.1 km", 1299, 80],
        ["Fun run, 7.5 km", 999, 120],
      ],
      limit: 4,
      sales: [0.06],
    },
    {
      key: "time-attack",
      host: "sports",
      title: "Generations on Wheels: Time Attack",
      category: "sports",
      about: [
        "Cars against the clock on the ground in Purbachal, with gymkhana and rallycross as well. It is the sporting half of the Generations on Wheels festival.",
        "This ticket is for watching. Bring something for your ears.",
      ],
      truth: madeUp("The motor festival took place on 11 and 12 December 2026"),
      poster: tickify(
        "shell-helix-presents-generations-on-wheels-2026-motorsport",
        "c9fe77506edc1a1f79070d503d3d909f",
      ),
      sources: [
        "https://www.tbsnews.net/features/wheels/generations-wheels-2026-festival-every-generation-petrolheads-1631531",
        "https://oazis.app/en/event/shell-helix-presents-generations-on-wheels-2026",
      ],
      venue: expo("Outdoor track"),
      sessions: [on(20, "10:00", 420), on(21, "10:00", 420)],
      tickets: [["Spectator", 300, 150]],
      sales: [0.03],
    },
  ].map(({ about, truth, ...event }) => ({
    ...event,
    description: [...about, truth].join("\n\n"),
  }));
}

/** Made-up customers. Number 1 is the account to show in a demo. */
export const customers = [
  "Tasnim Akter",
  "Rafiul Karim",
  "Sadia Islam",
  "Mahmudul Hasan",
  "Nabila Chowdhury",
  "Imran Kabir",
  "Farzana Yasmin",
  "Shuvo Das",
  "Ishrat Jahan",
  "Zubair Ahmed",
  "Anika Tabassum",
  "Rakib Uddin",
  "Priyanka Saha",
  "Tanvir Mahmud",
  "Lamia Rahman",
  "Sajid Hossain",
  "Mou Barua",
  "Kamrul Islam",
  "Sumaiya Khatun",
  "Arnab Roy",
  "Nusaiba Karim",
  "Fahim Faisal",
  "Rumana Begum",
  "Ashiqur Rahman",
  "Dipa Mondal",
  "Naimul Haque",
  "Samira Hossain",
  "Joy Chakma",
  "Afsana Mimi Khan",
  "Shahriar Alam",
  "Trisha Gomes",
  "Mehedi Zaman",
  "Raisa Tarannum",
  "Subrata Paul",
  "Humaira Sultana",
  "Omar Faruk",
  "Tania Sarker",
  "Rezwan Siddique",
  "Maliha Noor",
  "Sohel Rana Mia",
];
