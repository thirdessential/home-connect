import assert from "node:assert/strict";
import { test } from "node:test";
import { hasVoted, revertVote, voterId } from "../pollVote";

const poll = (votes: { userId: string; optionId: string }[], counts = { a: 0, b: 0 }) => ({
  _id: "p1",
  type: "poll",
  options: [{ id: "a", votes: counts.a }, { id: "b", votes: counts.b }],
  votes,
});

test("voterId reads string, populated and ObjectId-like user ids", () => {
  assert.equal(voterId({ userId: "u1" }), "u1");
  assert.equal(voterId({ userId: { _id: "u2" } }), "u2");
  assert.equal(voterId({ userId: { toString: () => "u3" } }), "u3");
  assert.equal(voterId(undefined), undefined);
});

test("a failed vote is fully rolled back: count AND recorded vote, so the retry guard no longer blocks", () => {
  const before = poll([], { a: 2, b: 1 });
  // the optimistic state the store sets before the request
  const optimistic = {
    ...before,
    options: [{ id: "a", votes: 3 }, { id: "b", votes: 1 }],
    votes: [{ userId: "me", optionId: "a" }],
  };
  assert.equal(hasVoted(optimistic.votes, "me"), true, "guard blocks while the vote is recorded");

  const reverted = revertVote(optimistic, "a", before.votes);
  assert.deepEqual(reverted.options, [{ id: "a", votes: 2 }, { id: "b", votes: 1 }]);
  assert.deepEqual(reverted.votes, []);
  assert.equal(hasVoted(reverted.votes, "me"), false, "retry must pass the guard after a failed vote");
});

test("rollback restores other users' earlier votes untouched and never drops a count below zero", () => {
  const others = [{ userId: "u9", optionId: "b" }];
  const optimistic = {
    ...poll([...others, { userId: "me", optionId: "a" }]),
    options: [{ id: "a", votes: 0 }, { id: "b", votes: 1 }],
  };
  const reverted = revertVote(optimistic, "a", others);
  assert.deepEqual(reverted.votes, others);
  assert.equal(reverted.options[0].votes, 0);
  assert.equal(reverted.options[1].votes, 1);
});

test("rollback with no snapshot leaves an empty vote list rather than undefined", () => {
  assert.deepEqual(revertVote(poll([{ userId: "me", optionId: "a" }]), "a", undefined).votes, []);
});
