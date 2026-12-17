export const extractHashtags = (text) =>
  [...new Set(
    [...text.matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]{1,50})(?![\p{L}\p{N}_])/gu)]
      .map((match) => match[1].toLowerCase())
  )];

export const extractMentionedUsernames = (text) =>
  [...new Set(
    [...text.matchAll(/(?:^|[^\p{L}\p{N}_])@([a-zA-Z0-9_]{3,20})(?![a-zA-Z0-9_])/gu)]
      .map((match) => match[1].toLowerCase())
  )];
