const templates = [
  "A quick tech update: AI tools are moving from demos to everyday workflows. What use case would save you the most time today? #AI #Technology",
  "Good digital habits still matter: verify sources, protect your privacy, and share news responsibly. #Tech #DigitalLife",
  "Today's science-and-tech thought: the best innovations make complex work feel simpler. #Science #Innovation",
  "Small productivity tip: batch similar tasks, silence nonessential alerts, and keep one clear priority. #Productivity #Technology",
];

export function composePost(index) {
  return templates[index % templates.length].slice(0, 500);
}
