# Benchmarks — Motive engine

Measured numbers for `engine/examples/bench.rs`, which drives the crate's axum
`Router` in-process (no socket, no HTTP client) and reports the median of 20
timed calls per case. Read this file with the caveat in each block: numbers are
only comparable on the same machine, power state and commit.

Every block is append-only. The **baseline** block below is the "before text
layers" state and must never be edited; later states go in new dated blocks.

---

## Baseline — before text layers

### Environment

| Field | Value |
|---|---|
| Date / time | 2026-12-12 12:03 EET (2026-12-12 10:03 UTC) |
| Commit | `f860b4d` — `feat(engine): apply layer filters in render, single shared image decoder` |
| CPU | 13th Gen Intel(R) Core(TM) i7-13620H, 10 cores / 16 threads (1 socket, 2 threads per core), x86_64, max 4900 MHz |
| RAM | 15 GiB total (4.0 GiB swap), `free -h`: 671 MiB free, 10 GiB buff/cache at run time |
| OS | Arch Linux (rolling), kernel `7.3.8-zen1-1-zen` |
| Toolchain | `rustc 1.100.1 (20ddd0171 2026-11-25)`, `cargo 1.100.1 (3acc79c0c 2026-11-05)` |
| Build profile | `--release` with no `[profile.release]` override in `engine/Cargo.toml`, i.e. cargo defaults: `opt-level=3`, `lto=false`, `codegen-units=16`, debug info off, `panic=unwind` |
| Cache state | Warm: `cargo build --release --example bench` finished first, then three back-to-back runs of the already-built binary |
| Power mode | **Not a performance setup.** `scaling_governor = powersave`; `lscpu` reported CPU(s) scaling MHz 33 % during the session. No system setting was changed for the measurement. |
| Not measured | RAM speed / timings, GPU, ambient temperature, thermal throttling |

### Results

Median across the three runs of each per-run median. Times in milliseconds,
lower is better.

| Case | Run 1 | Run 2 | Run 3 | Median of 3 runs |
|---|---:|---:|---:|---:|
| palette, 1080x1350, count=5 | 5.7199 | 5.7571 | 5.8208 | **5.7571** |
| filter `neon`, 1080x1350 | 14.5650 | 14.6089 | 14.7078 | **14.6089** |
| filter `noir`, 1080x1350 | 7.4889 | 7.4686 | 7.3544 | **7.4686** |
| filter `warm`, 1080x1350 | 12.2714 | 12.1215 | 12.1399 | **12.1399** |
| filter `posterize`, 1080x1350 | 4.8092 | 4.8220 | 4.8341 | **4.8220** |
| render demo (image layer + rect), 1080x1350 | 16.6236 | 16.7688 | 17.0656 | **16.7688** |

Each cell is the median of 20 calls inside that process, printed by
`cargo run --release --example bench`.

### Raw output

```text
$ cargo run --release --example bench   # run 1
palette (1080x1350): median 5.719884ms
neon (1080x1350): median 14.564971ms
noir (1080x1350): median 7.488875ms
warm (1080x1350): median 12.271449ms
posterize (1080x1350): median 4.809218ms
render demo (1080x1350): median 16.623591ms
```

```text
$ cargo run --release --example bench   # run 2
palette (1080x1350): median 5.757055ms
neon (1080x1350): median 14.608916ms
noir (1080x1350): median 7.46855ms
warm (1080x1350): median 12.121516ms
posterize (1080x1350): median 4.822002ms
render demo (1080x1350): median 16.768762ms
```

```text
$ cargo run --release --example bench   # run 3
palette (1080x1350): median 5.820794ms
neon (1080x1350): median 14.70784ms
noir (1080x1350): median 7.354434ms
warm (1080x1350): median 12.139925ms
posterize (1080x1350): median 4.834066ms
render demo (1080x1350): median 17.065636ms
```

---

## Windows — to be filled in by the Windows teammate

Empty on purpose: nobody has run the bench on Windows yet, so there are no
numbers to report. Do not copy the Linux figures here.

Fill in the same fields (date/time, commit, CPU, cores, RAM, OS + build, rustc,
release profile, warm cache, power mode) plus a results table and the three raw
outputs. Suggested commands, from the repository root in PowerShell:

```powershell
cd engine
cargo build --release --example bench
# then, three times, paste each output block below this section:
cargo run --release --example bench
```

```powershell
# machine data
(Get-CimInstance Win32_Processor | Select-Object -First 1) | Format-List Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed
Get-CimInstance Win32_PhysicalMemory | Measure-Object -Property Capacity -Sum | Select-Object Sum
Get-CimInstance Win32_OperatingSystem | Format-List Caption,Version,BuildNumber
rustc --version
cargo --version
powercfg /getactivescheme
(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\PowerSettings\54533251-82be-4824-96c1-47b60b740d00\be337238-0d82-4146-a960-4f3749d470c7' -ErrorAction SilentlyContinue).Attributes
```

### Results (Windows)

| Case | Run 1 | Run 2 | Run 3 | Median of 3 runs |
|---|---:|---:|---:|---:|
| palette, 1080x1350, count=5 | — | — | — | — |
| filter `neon`, 1080x1350 | — | — | — | — |
| filter `noir`, 1080x1350 | — | — | — | — |
| filter `warm`, 1080x1350 | — | — | — | — |
| filter `posterize`, 1080x1350 | — | — | — | — |
| render demo, 1080x1350 | — | — | — | — |

### Raw output (Windows)

```text
$ cargo run --release --example bench   # run 1
(paste here)

$ cargo run --release --example bench   # run 2
(paste here)

$ cargo run --release --example bench   # run 3
(paste here)
```

---

## After text layers

Same machine, same shell session and the same `powersave` governor as the
baseline, three more back-to-back runs of the rebuilt binary. The baseline
block above is untouched; compare only within this machine and power state.

### Environment

| Field | Value |
|---|---|
| Date / time | 2026-12-12 12:28 EET (10:28 UTC) |
| Commit | `3d0aaf3` — `feat(engine): add the demo render fixture and use it in smoke and bench` |
| CPU | 13th Gen Intel(R) Core(TM) i7-13620H, 10 cores / 16 threads, max 4900 MHz |
| RAM | 15 GiB total, 4.0 GiB swap |
| OS | Arch Linux (rolling), kernel `7.3.8-zen1-1-zen` |
| Toolchain | `rustc 1.100.1`, `cargo 1.100.1` |
| Build profile | `--release`, cargo defaults (`opt-level=3`, `lto=false`, `codegen-units=16`) |
| Cache state | Warm: rebuilt, then three back-to-back runs |
| Power mode | `scaling_governor = powersave`, unchanged since the baseline (deliberate, so the blocks stay comparable) |

### Results

| Case | Run 1 | Run 2 | Run 3 | Median of 3 runs |
|---|---:|---:|---:|---:|
| palette, 1080x1350, count=5 | 5.9326 | 5.8126 | 5.9728 | **5.9326** |
| filter `neon`, 1080x1350 | 14.7097 | 14.5779 | 14.6759 | **14.6759** |
| filter `noir`, 1080x1350 | 7.3777 | 7.3996 | 7.3748 | **7.3777** |
| filter `warm`, 1080x1350 | 12.0909 | 12.2147 | 12.1484 | **12.1484** |
| filter `posterize`, 1080x1350 | 4.8094 | 4.8930 | 4.8061 | **4.8094** |
| render demo (image layer + rect), 1080x1350 | 16.2604 | 16.4156 | 16.4743 | **16.4156** |
| render demo fixture (neon image + rect + title), 1080x1350 | 12.0346 | 12.0080 | 12.1341 | **12.0346** |

Reading this block:

- The palette and filter rows do not touch the text code, so they should match
  the baseline within noise; they land within ~4 % of it on every row, which is
  the run-to-run spread seen here.
- The fixture row is *faster* than the synthetic render row and that is expected:
  its image layer decodes from a 16x16 source and is resized up to 540x675, while
  the synthetic row decodes a full 1080x1350 PNG. The figure is a whole-request
  time (decode of the layer, neon filter, rect, 13 glyphs of title at size 120,
  PNG encode of 1080x1350), so it is the number the demo path actually costs, not
  the cost of text on its own.
- Text adds antialiased glyph blending over 90x120 px boxes; no separate
  text-only row exists, so no text-only cost is claimed here.

### Raw output

```text
$ cargo run --release --example bench   # run 1
palette (1080x1350): median 5.932647ms
neon (1080x1350): median 14.709663ms
noir (1080x1350): median 7.377736ms
warm (1080x1350): median 12.090898ms
posterize (1080x1350): median 4.809439ms
render demo (1080x1350): median 16.26038ms
render demo fixture (1080x1350): median 12.034613ms
```

```text
$ cargo run --release --example bench   # run 2
palette (1080x1350): median 5.812607ms
neon (1080x1350): median 14.577936ms
noir (1080x1350): median 7.39958ms
warm (1080x1350): median 12.214675ms
posterize (1080x1350): median 4.893004ms
render demo (1080x1350): median 16.415629ms
render demo fixture (1080x1350): median 12.007955ms
```

```text
$ cargo run --release --example bench   # run 3
palette (1080x1350): median 5.972751ms
neon (1080x1350): median 14.675883ms
noir (1080x1350): median 7.374758ms
warm (1080x1350): median 12.148397ms
posterize (1080x1350): median 4.806095ms
render demo (1080x1350): median 16.4743ms
render demo fixture (1080x1350): median 12.13411ms
```
