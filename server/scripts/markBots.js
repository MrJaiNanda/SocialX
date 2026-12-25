import mongoose from "mongoose";
import dotenv from "dotenv";
import User from "../src/models/User.js";
import { loadConfig } from "../bots/config.js";

dotenv.config();

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error("Set MONGO_URI to the intended local or staging database first.");
  }
  const { accounts } = loadConfig();
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const users = await User.find({
      username: { $in: accounts.map((account) => account.username) },
    }).select("username emailVerified isEmailVerified isBot").lean();
    const byUsername = new Map(users.map((user) => [user.username, user]));
    const candidates = accounts.map((account) => {
      const user = byUsername.get(account.username);
      return {
        username: account.username,
        exists: Boolean(user),
        emailVerified: Boolean(user?.emailVerified || user?.isEmailVerified),
        isBot: Boolean(user?.isBot),
      };
    });
    const confirm = process.argv.includes("--confirm");
    if (!confirm) {
      console.log(JSON.stringify(candidates, null, 2));
      return;
    }

    const eligibleIds = users
      .filter((user) => user.emailVerified === true || user.isEmailVerified === true)
      .map((user) => user._id);
    const result = eligibleIds.length
      ? await User.updateMany(
        { _id: { $in: eligibleIds } },
        { $set: { isBot: true, botLabel: "Automated SocialX account" } }
      )
      : { modifiedCount: 0 };
    console.log(JSON.stringify({
      verifiedAccountsMarked: result.modifiedCount,
      accounts: candidates,
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
