# Connect AHIM MCP Server to an MCP-capable client

After deployment, configure the remote MCP endpoint:

`https://YOUR-DOMAIN/api/mcp`

Authentication header:

`Authorization: Bearer <MCP_READ_TOKEN>`

Use the admin token only for trusted administrative workflows. Keep tokens in the client's secure credential store; never paste them into prompts or tool inputs.

The exact UI for adding a remote MCP server depends on the client, account plan, and current connector settings. Verify current support for remote Streamable HTTP MCP servers and bearer-token authentication before configuring it.
