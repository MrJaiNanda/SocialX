import mongoose from "mongoose";
import dotenv from "dotenv";
import User from "../src/models/User.js";

dotenv.config();

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const usernames = ["newsbot_sx"];
  if (!process.argv.includes("--confirm")) {
    const users = await User.find({ username: { $in: usernames } })
      .select("username isBot")
      .lean();
    console.log(JSON.stringify(users.map((user) => ({
      username: user.username,
      isBot: Boolean(user.isBot),
    })), null, 2));
    await mongoose.disconnect();
    return;
  }

  await User.updateMany(
    { username: { $in: usernames } },
    { $set: { isBot: true, botLabel: "Automated · Tech News" } }
  );
  console.log("Marked confirmed bot account.");
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
