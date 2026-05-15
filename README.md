# Phantom

An interactive essay on phantom traffic jams. Five live simulations of the Nagel-Schreckenberg cellular automaton walk the reader from a single biased rule to a complete explanation of why a wave of brake lights propagates backward through a platoon of cars for no visible reason.

**Live:** https://pablowilliams.github.io/Phantom/

## What is here

A single long-form page in five parts.

1. **The mystery.** A circular one lane road of one hundred cells. The reader controls density, random braking probability, and maximum speed, and can perturb one car at a time. Within seconds of pressing play, a jam appears where no obstacle exists.
2. **The model.** The four rule update of Nagel and Schreckenberg applied one rule at a time to a small linear segment. Each rule button changes the cars and announces, in plain language, what changed.
3. **The fundamental diagram.** Thirty simulations at different densities, plotted as the relationship between density and flow. The reader drags a vertical cursor on the diagram and watches the corresponding simulation run live on a small companion ring.
4. **Space and time.** A scrolling space-time canvas of the road over two hundred ticks. Backward leaning streaks are the jam waves. The figure is paired with a numerical summary so non-visual readers get the equivalent information.
5. **What actually fixes them.** Two rings side by side under identical noise. Vanilla Nagel-Schreckenberg on the left, an intervention the reader picks (lower random braking, lower maximum speed, or no random braking) on the right.

## How the model works

A one dimensional cellular automaton with periodic boundary conditions. Each cell is either empty or contains a car carrying an integer velocity from zero to a maximum, by default five. Every tick, every car updates in four rules applied in parallel.

1. Acceleration. If velocity is below the maximum, increase it by one.
2. Slowing. If the gap to the next car ahead is smaller than the current velocity, reduce velocity to the size of the gap.
3. Randomisation. With probability p, if velocity is positive, reduce it by one.
4. Movement. Each car advances by its current velocity.

Randomness is supplied by a seeded Mulberry32 PRNG. The companion ring in part three and the two rings in part five are driven by the same seed so differences between them reflect the chosen intervention rather than luck.

## Stack

Vanilla HTML, CSS, JavaScript. No build step. No frameworks. No third party scripts. SVG for the rings and the rule walker. Canvas for the space-time diagram because its DOM count would be hundreds of thousands of cells. Total payload under 40 KB.

## Accessibility

Built to WCAG 2.2 AA.

- Single H1, semantic landmarks, scroll-margin on each article so anchor jumps land cleanly.
- Every slider has a visible label, a current value rendered in an output element, and an aria-valuetext that includes units.
- Status messages (jam formed, jam cleared, simulation complete, slider value crossed a threshold) go through a polite live region and are throttled so a screen reader is never flooded.
- The space-time canvas is paired with a structured textual summary because no equivalent alternative text can substitute for the emergent visual pattern. The summary updates only on user-driven events.
- All figures default to paused. A reduce motion toggle in the header mirrors the operating system preference and adds an override that suppresses continuous animation while preserving direct interaction (sliders still work, step buttons still step).
- Focus rings are visible against the dark surfaces and against the figures themselves.
- Indicators in the rings encode car state with both colour (jam red, slow amber, free green) and a position pattern, so colour alone is never the carrier of meaning.

## Run locally

```bash
git clone https://github.com/pablowilliams/Phantom.git
cd Phantom
open index.html
```

## Sources

Nagel and Schreckenberg, 1992. *A cellular automaton model for freeway traffic*. Journal de Physique I 2(12), 2221.

Sugiyama et al., 2008. *Traffic jams without bottlenecks: experimental evidence for the physical mechanism of the formation of a jam*. New Journal of Physics 10.

Treiber, Hennecke and Helbing, 2000. *Congested traffic states in empirical observations and microscopic simulations*. Physical Review E 62(2).

Stern et al., 2018. *Dissipation of stop-and-go waves via control of autonomous vehicles*. Transportation Research Part C 89.
