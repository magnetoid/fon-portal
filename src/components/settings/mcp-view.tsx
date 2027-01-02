"use client";

import { useEffect, useState } from "react";
import { Problem } from "../purchases/parts";
import { TextField } from "../work/fields";
import { AgentAccess } from "./agent-access";
import { ImportLists } from "./imports";
import { JanusAccess } from "./janus-access";

/** Everything about agents in one place: Janus, what waits for approval, the keys, and how to connect. */
export function McpView() {
  const [copied, setCopied] = useState(false), [problem, setProblem] = useState("");
  const [address, setAddress] = useState("");
  useEffect(() => setAddress(`${location.origin}/api/mcp`), []);
  const copy = () => navigator.clipboard.writeText(address).then(() => setCopied(true), () => setProblem("Your browser did not copy it. Select the text and copy it yourself."));
  return (
    <section>
      <JanusAccess />
      <ImportLists />
      <AgentAccess />
      <section className="panel" aria-labelledby="mcp-connect">
        <h2 id="mcp-connect">How to connect an AI tool</h2>
        <ol className="steps-list">
          <li>Choose “New key”, and name the agent. To propose lists it needs “Read and change”.</li>
          <li>Put the address below and the key into the settings of the AI tool, as an MCP server over HTTP.</li>
          <li>Ask it something, such as “What is late this week?”, or give it a file and ask it to propose the rows.</li>
        </ol>
        <div className="copy-line"><TextField label="Address of the portal for MCP" value={address} readOnly onChange={() => {}} /><button type="button" className="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy the address"}</button></div>
        <Problem text={problem} />
        <p className="quiet">It works with tools that take a key, such as Claude Code. Tools that only offer a sign-in window cannot connect yet. What an agent reads goes to the AI service behind it.</p>
      </section>
    </section>
  );
}
