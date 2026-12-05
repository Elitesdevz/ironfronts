# Ironfronts Documentation

This handbook describes the current repository and runtime. Source code is authoritative when an implementation detail changes.

## Start here

- [Repository architecture](architecture.md): runtime boundaries, data flow, and directory map.
- [Development and QA](development.md): setup, scripts, checks, and local workflows.
- [Deployment](deployment.md): production topology, configuration, persistence, and operations.

## Runtime components

- [Auth server](auth-server/README.md): accounts, sessions, API, tickets, and configuration.
- [Game server](game-server/README.md): authoritative simulation, protocol, operations, persistence, and validation.
- [Browser client](client/README.md): bootstrap, authentication, connection, controls, audio, and teardown.
- [WebGPU rendering](client/rendering.md): world loading, GPU pipeline, quality, diagnostics, and performance.

## Build pipeline

- [World generator](world-generator/README.md): source data, deterministic stages, and validation.
- [Generated world artifacts](world-generator/artifacts.md): manifest, binary formats, and deployment contract.

## Game server references

- [Architecture](game-server/architecture.md)
- [Protocol v10](game-server/protocol.md)
- [Simulation](game-server/simulation.md)
- [Configuration, operations, and persistence](game-server/operations.md)
- [Validation and troubleshooting](game-server/validation.md)

## Game design

- [Campaign pacing and opening economy](game-design/campaign-pacing.md)
- [Naval units, concealment, and refits](game-design/naval-units-and-refits.md)
