# 03. Self-testing binary adder

Build a one-bit full adder, exercise every possible input and trace failed rows back to a specific output. Then install the component for use in another circuit.

## 1. Set the acceptance test

Open **Project menu → Project tutorials → Self-testing binary adder**. U1 contains a full-adder logic package. Its three inputs A, B and CIN represent two bits plus the carry from a previous stage. SUM and COUT together represent the total.

There are eight input combinations and four possible totals. Make a small table with columns for row number, A, B, CIN, SUM, COUT and total. Fill in the first and last rows before running.

## 2. Verify all seven connections

On Uno connect VCC to 5V and GND to GND1. A, B and CIN use D2, D3 and D4. SUM and COUT return to D5 and D6. On ESP32 the supply is 3V3 and the five signals in the same order are IO18, IO19, IO21, IO22 and IO23.

Inspect the package with **Add parts → On bench**. Leave manual drives off. A missing input is unresolved. Check the power and ground terminals before interpreting any logic values.

## 3. Read the entire sequence

Press **Run simulation**. Look for rows 0 through 7 followed by PASS. Expected totals in row order are `0, 1, 1, 2, 1, 2, 2, 3`. The sweep takes about two simulated seconds.

Pause at row 3. Its binary input pattern is 011, with A as the low bit. A and B are high, CIN is low. The sum is binary 10, so SUM is low and COUT is high. At row 7 both outputs are high.

## 4. Understand the independent check

Find the loop that shifts the row index. `i & 1` extracts A. Shifting right once selects B and shifting twice selects CIN. The sketch waits 10 ms before sampling both outputs.

The readback calculation is `SUM + 2 × COUT`. The expected answer comes from adding the three input bits. These are separate paths. Comparing the output with the same lookup used by the package would conceal an incorrect truth table.

## 5. Create a recognizable failure

Stop and exchange only the two output pin numbers in the declaration of `sumPin` and `carryPin`. Run one complete sweep. Rows 0 and 7 should still pass. The other six rows should fail because the order of the two result bits is reversed.

Undo the code edit and rerun. Confirm eight consecutive passes. If some rows still fail, check for a manually driven output or an input lead moved to a different GPIO.

## 6. Install and reuse the part

Open **Projects & history → Examples → Component packages**. Locate full-adder, inspect the pin order and choose **Install**. Search for full-adder under **Add parts → Catalog**. Place another copy on a new bench after saving your current project.

For a two-bit extension, connect the low stage COUT to the high stage CIN. Provide separate inputs to both stages and a shared return. Compute the final result as `SUM0 + 2 × SUM1 + 4 × COUT1`. Try 3 plus 1. The expected result is binary 100. Each placed package keeps its truth table when uninstalled from the local catalog.
