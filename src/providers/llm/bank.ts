import type { Script } from "../../types.js";

/** Original, hand-written demo scripts (English) used by the offline `template` provider. */
interface Entry {
  topic: string;
  title: string;
  description: string;
  tags: string[];
  scenes: { narration: string; visualPrompt: string; keywords: string[] }[];
}

const CTA = "Follow for more space facts.";

export const SPACE_BANK: Entry[] = [
  {
    topic: "Why one spin of Venus takes longer than its year",
    title: "On Venus, a Day Is Longer Than a Year",
    description: "Venus spins so slowly that one rotation takes longer than its trip around the Sun.",
    tags: ["space", "venus", "astronomy", "science facts"],
    scenes: [
      { narration: "On Venus, one full spin takes longer than a whole trip around the Sun.", visualPrompt: "Venus wrapped in golden clouds against black space", keywords: ["venus", "planet"] },
      { narration: "Venus rotates incredibly slowly. A single rotation takes about two hundred and forty three Earth days.", visualPrompt: "a slowly turning cloudy planet with a glowing rim", keywords: ["planet rotation", "space"] },
      { narration: "Yet it circles the Sun in only about two hundred and twenty five Earth days.", visualPrompt: "a small planet on an orbit around a bright sun", keywords: ["orbit", "sun"] },
      { narration: "Even stranger, it spins backwards, so the Sun rises in the west and sets in the east.", visualPrompt: "sunrise over a rocky orange horizon with thick clouds", keywords: ["sunrise", "orange sky"] },
      { narration: "Thick clouds trap heat there, making Venus the hottest planet in our solar system.", visualPrompt: "a glowing hot cracked volcanic landscape under a heavy sky", keywords: ["volcano", "lava"] },
      { narration: CTA, visualPrompt: "a calm starry night sky with a bright planet", keywords: ["stars", "night sky"] },
    ],
  },
  {
    topic: "A sugar cube of neutron star",
    title: "A Sugar Cube of Neutron Star Weighs Millions of Tons",
    description: "Neutron stars are the densest stars we can observe.",
    tags: ["space", "neutron star", "astronomy", "science facts"],
    scenes: [
      { narration: "A neutron star is what remains when a giant star collapses, and it is almost unbelievably dense.", visualPrompt: "a tiny glowing blue-white star core with energy rings", keywords: ["star", "supernova"] },
      { narration: "It packs more mass than our Sun into a ball only about twenty kilometres across.", visualPrompt: "a small bright sphere beside a huge sun for scale", keywords: ["sun", "scale"] },
      { narration: "A sugar cube of that material would weigh hundreds of millions of tons.", visualPrompt: "a glowing cube floating in space bending the light around it", keywords: ["cube", "gravity"] },
      { narration: "Its gravity is so strong that any mountains on the surface would be only millimetres tall.", visualPrompt: "a perfectly smooth shiny sphere with a tiny ridge", keywords: ["smooth sphere", "surface"] },
      { narration: "Some of these stars spin hundreds of times every second, sweeping beams like cosmic lighthouses.", visualPrompt: "a pulsar with two narrow beams of light sweeping through a nebula", keywords: ["pulsar", "lighthouse"] },
      { narration: CTA, visualPrompt: "a calm starry night sky with a faint nebula", keywords: ["nebula", "night sky"] },
    ],
  },
  {
    topic: "How old sunlight really is",
    title: "Sunlight Is Thousands of Years Old",
    description: "Light takes minutes to reach Earth, but far longer to escape the Sun's interior.",
    tags: ["space", "sun", "astronomy", "science facts"],
    scenes: [
      { narration: "The sunlight on your face left the Sun about eight minutes ago.", visualPrompt: "a bright sun with rays streaming across dark space", keywords: ["sun", "sunlight"] },
      { narration: "But that is only the final leg of a very long journey.", visualPrompt: "a long winding path of light through a glowing orange fog", keywords: ["light trail", "fog"] },
      { narration: "Inside the Sun, light is absorbed and re-emitted again and again, bouncing around in the dense core.", visualPrompt: "countless glowing particles bouncing inside a fiery sphere", keywords: ["particles", "plasma"] },
      { narration: "Scientists estimate it can take tens of thousands of years, or more, to reach the surface.", visualPrompt: "a vast hourglass of golden sand under starlight", keywords: ["hourglass", "time"] },
      { narration: "Then it crosses about one hundred and fifty million kilometres to Earth in just eight minutes.", visualPrompt: "a small blue Earth with a beam of sunlight arriving", keywords: ["earth", "space"] },
      { narration: CTA, visualPrompt: "a calm starry night sky over a quiet horizon", keywords: ["stars", "horizon"] },
    ],
  },
  {
    topic: "Why Moon footprints last so long",
    title: "Moon Footprints Could Last Millions of Years",
    description: "With no wind or rain, tracks on the Moon wear away extremely slowly.",
    tags: ["space", "moon", "astronomy", "science facts"],
    scenes: [
      { narration: "The footprints left by astronauts on the Moon may still be there millions of years from now.", visualPrompt: "a lone bootprint in grey lunar dust under a black sky", keywords: ["moon", "footprint"] },
      { narration: "On Earth, wind and rain wear away tracks in days.", visualPrompt: "a muddy path with rain washing away footprints", keywords: ["rain", "path"] },
      { narration: "The Moon has no weather and almost no atmosphere to erode them.", visualPrompt: "a silent grey moonscape with a pale blue Earth in the sky", keywords: ["moon surface", "earth"] },
      { narration: "Only tiny space dust slowly grinds the surface, and it works very, very slowly.", visualPrompt: "specks of dust drifting down onto a grey crater floor", keywords: ["dust", "crater"] },
      { narration: "Between nineteen sixty nine and nineteen seventy two, twelve people walked there, and their bootprints are still waiting.", visualPrompt: "a row of bootprints leading across a moonlit plain", keywords: ["tracks", "moon"] },
      { narration: CTA, visualPrompt: "a calm starry night sky with a crescent moon", keywords: ["crescent moon", "stars"] },
    ],
  },
  {
    topic: "The planet that would float in water",
    title: "Saturn Is Light Enough to Float",
    description: "Saturn's average density is lower than that of water.",
    tags: ["space", "saturn", "astronomy", "science facts"],
    scenes: [
      { narration: "Saturn is so light for its size that it would float in water, if you could find a bathtub big enough.", visualPrompt: "Saturn floating in a giant glowing pool of water", keywords: ["saturn", "float"] },
      { narration: "It is made mostly of hydrogen and helium, the two lightest elements.", visualPrompt: "pale golden swirling gas clouds", keywords: ["gas clouds", "swirl"] },
      { narration: "Its average density is lower than water.", visualPrompt: "a feather and a droplet balanced on a scale in space", keywords: ["scale", "feather"] },
      { narration: "Yet it is about ninety five times more massive than Earth.", visualPrompt: "a tiny blue Earth beside a giant ringed planet", keywords: ["earth", "saturn"] },
      { narration: "Its famous rings are made of countless pieces of ice and rock, from tiny grains to chunks as big as houses.", visualPrompt: "close view of sparkling icy ring particles", keywords: ["ice", "rings"] },
      { narration: CTA, visualPrompt: "a calm starry night sky with a ringed planet in the distance", keywords: ["stars", "planet"] },
    ],
  },
];

export function findEntry(topic: string): Entry | undefined {
  const t = topic.trim().toLowerCase();
  return SPACE_BANK.find((e) => e.topic.toLowerCase() === t || e.title.toLowerCase() === t);
}

export function genericScript(topic: string, niche: string): Script {
  return {
    title: topic.slice(0, 90),
    description: `A template video about ${topic}. Configure an LLM script provider to generate real scripts for "${niche}".`,
    tags: [niche],
    scenes: [
      { narration: `Here is a quick look at ${topic}.`, visualPrompt: `abstract artwork about ${topic}`, keywords: [niche] },
      { narration: "This clip was made with the offline template provider, so it has placeholder wording.", visualPrompt: "an abstract gradient with soft shapes", keywords: ["abstract"] },
      { narration: `To get real scripts about ${niche}, set a script provider such as OpenAI, Gemini or Ollama in your config.`, visualPrompt: "a glowing abstract network", keywords: ["network"] },
      { narration: "Follow for more.", visualPrompt: "a calm abstract gradient", keywords: ["gradient"] },
    ],
  };
}
