# From noise to motion

*What does a diffusion policy learn before you show it your task?*

**Pranav Belligundu** · Dec 2026

For the last few years, robotics researchers have been trying to copy the playbook that made ChatGPT and image AI so good. Instead of teaching a robot one narrow trick from scratch, the goal is to give it a broad "education" first, then quickly teach it new tasks using just a few examples.

The problem is that you can't just scrape the internet to teach a robot. Someone has to physically steer it (like playing a video game) to record examples—capturing camera video alongside every tiny joint movement and grip. This is really expesive thus, making robot data slow and expensive to collect. 

So the big question is: how much of a head start does that broad training actually give a robot when it's time to learn a new skill?

I tested this on a simulated chore where a two-armed robot had to move objects into specific spots, using an AI model called [ABC-DiT](https://abc.bot/).

- If I only gave the robot a good "eye" for recognizing objects plus 12 hours of practice, it succeeded 15.7% of the time.

- If I started with a robot that already had full, broad training, its success rate jumped to 38.0%.

Here is something I found. If I took that same pretrained policy and fine-tuned it on just over an hour of demonstrations, its success rate dropped from **30.7% to 15.9%**. Why?

To make sense of those numbers, it helps to know what the model is actually learning to predict.

## What does a diffusion policy generate?

<figure>
  <img src="../assets/media/lego_sort.gif" alt="Robot sorting LEGO pieces into colored bins" width="100%" loading="lazy" />
  <figcaption>Sorting LEGO pieces (<a href="https://abc.bot/assets/results/lego_sort_720p.mp4">full video ↗</a>) · Look right before each reach. Which piece would you pick up next? <a href="https://abc.bot/">ABC team</a>, autonomous real-world rollout.</figcaption>
</figure>

There’s a slightly annoying problem with learning from demonstrations. If I froze the clip above right before a reach and asked ten people to take over, I’d probably get several different answers for what the robot should do next. Even two people who agree on which piece to pick up might use different hands.

In **behavior cloning**, we train a policy to imitate the actions people take given what the robot can see and the current state of its arms. Suppose that, from the same starting position, half the demonstrators reach 10 cm to the left and half reach 10 cm to the right. What single horizontal displacement minimizes the average squared error?

Zero. In other words, the best prediction under that objective could leave the gripper sitting between two perfectly good pieces.

What I’d like to learn is a distribution over possible reaches. I can then sample one reach and follow through with it. That’s the appeal of using a [diffusion policy](https://diffusion-policy.cs.columbia.edu/) here.

<figure class="plot"><strong>Two valid reaches and their average</strong><svg width="100%" viewBox="0 0 620 265" role="img" aria-label="Two valid reaches and their average" font-family="system-ui, sans-serif"><line x1="310" y1="225" x2="125" y2="62" stroke="#00695f" stroke-width="3" stroke-dasharray=""/><text x="125" y="30" font-size="17" fill="#00695f" text-anchor="middle">Left</text><rect x="102" y="47" width="46" height="30" rx="5" fill="#00695f"/><line x1="310" y1="225" x2="495" y2="62" stroke="#00695f" stroke-width="3" stroke-dasharray=""/><text x="495" y="30" font-size="17" fill="#00695f" text-anchor="middle">Right</text><rect x="472" y="47" width="46" height="30" rx="5" fill="#00695f"/><line x1="310" y1="225" x2="310" y2="62" stroke="#af451c" stroke-width="3" stroke-dasharray="6 6"/><text x="310" y="30" font-size="17" fill="#af451c" text-anchor="middle">Mean</text><circle cx="310" cy="225" r="10" fill="#182e33"/><text x="310" y="257" font-size="17" fill="#182e33" text-anchor="middle">Start</text><circle id="hand" cx="310" cy="62" r="13" fill="#fff" stroke="#af451c" stroke-width="5"/></svg><div class="tools" hidden id="routes"><button type="button">Left reach</button><button type="button" aria-pressed="true">Mean</button><button type="button">Right reach</button></div><figcaption>Each demonstration ends on a piece. The average endpoint misses both.</figcaption></figure>

## From image diffusion to robot actions

In a conventional image diffusion model, the training process gradually corrupts an image with noise. The network learns how to reverse that corruption at different noise levels. To generate an image, we start with fresh noise and repeatedly use the network’s predictions to refine it.

[Chi et al.](https://diffusion-policy.cs.columbia.edu/) applied this idea to robot control. The camera images are inputs. The thing we generate is a sequence of future actions.

<figure>
  <img src="../assets/media/unlock_key.gif" alt="Robot orienting a key and approaching a lock for insertion" width="100%" loading="lazy" />
  <figcaption>Unlocking a lock (<a href="https://abc.bot/assets/results/unlock_720p.mp4">full video ↗</a>) · Watch how the orientation of the key during the approach matters for the insertion. <a href="https://abc.bot/">ABC team</a>, autonomous real-world rollout.</figcaption>
</figure>

Imagine predicting the position of the gripper one instant at a time. Once you’ve decided how to approach the lock, you’d like the next few actions to agree with that decision. One way to encourage this is to predict a short sequence of actions jointly. This is called **action chunking**.

ABC-DiT, the diffusion transformer I worked with, generates 30 actions at a time. Each action has 14 values describing the two arms and grippers. So the object we’re generating is a 30 × 14 array.

### Why predict actions you’re going to throw away?

In my evaluations, the robot executed the first 15 actions and then asked the policy for another 30. Suppose the key slips while the robot is reaching for the lock. The second prediction now has a chance to account for that. Meanwhile, predicting the whole approach together gives the model a way to coordinate what the wrist and gripper do over time.

This is called *receding horizon control*. There’s another loop inside it, which is easy to miss when watching the clip.

### Flow matching, one number at a time

ABC uses a related generative method called **rectified flow matching**. Instead of simulating a long sequence of corruption steps during training, we draw a straight line between a demonstration and a random sample of noise. We pick a point on that line and train the model to predict its direction and speed. Here’s the core of the [training code](https://github.com/pranav-B21/abc/blob/pranav_dev/abc_minimal/dit.py), leaving out prefix conditioning.

```python
x_t = (1 - t) * actions + t * noise
target_velocity = noise - actions
```

For a second, forget about 419 of those numbers. Say the remaining value in the demonstration is 2 and the random noise value is −1. Halfway along the line connecting them, the input is 0.5 and the target velocity is −3.

Why would I want the model to point *away* from the action I’m trying to generate?

At inference time, I start at the noisy end and run time backwards. If the model predicts −3 at the halfway point and I take a time step of −0.1, I get `0.5 + (−3)(−0.1) = 0.8`. I’ve moved closer to 2.

<figure class="plot"><strong>One coordinate of a noisy action</strong><svg width="100%" viewBox="0 0 620 180" role="img" aria-label="One coordinate of a noisy action" font-family="system-ui, sans-serif"><line x1="70" y1="72" x2="102" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="102" y1="72" x2="95" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="102" y1="72" x2="95" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="118" y1="72" x2="150" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="150" y1="72" x2="143" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="150" y1="72" x2="143" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="166" y1="72" x2="198" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="198" y1="72" x2="191" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="198" y1="72" x2="191" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="214" y1="72" x2="246" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="246" y1="72" x2="239" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="246" y1="72" x2="239" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="262" y1="72" x2="294" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="294" y1="72" x2="287" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="294" y1="72" x2="287" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="310" y1="72" x2="342" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="342" y1="72" x2="335" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="342" y1="72" x2="335" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="358" y1="72" x2="390" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="390" y1="72" x2="383" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="390" y1="72" x2="383" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="406" y1="72" x2="438" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="438" y1="72" x2="431" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="438" y1="72" x2="431" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="454" y1="72" x2="486" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="486" y1="72" x2="479" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="486" y1="72" x2="479" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="502" y1="72" x2="534" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="534" y1="72" x2="527" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="534" y1="72" x2="527" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="550" y1="72" x2="582" y2="72" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="582" y1="72" x2="575" y2="66" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="582" y1="72" x2="575" y2="78" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><text x="66" y="34" font-size="17" fill="#565a76" text-anchor="start">Noise  −1</text><text x="562" y="34" font-size="17" fill="#00695f" text-anchor="end">Action  2</text><circle cx="70" cy="72" r="6" fill="#565a76"/><circle cx="550" cy="72" r="6" fill="#00695f"/><circle id="point" cx="310" cy="72" r="11" fill="#af451c"/><text x="310" y="122" font-size="17" fill="#182e33" text-anchor="middle">Inference runs from t = 1 to t = 0  →</text><text id="readout" x="310" y="158" font-size="17" fill="#af451c" text-anchor="middle">t = 0.5     ·     x = 0.5</text></svg><div class="tools" hidden><label for="step">Noise</label><input id="step" type="range" min="0" max="10" value="5" aria-label="Steps from noise toward the demonstration"><span>Action</span><button type="button" id="play">Replay</button></div><figcaption>Arrows show the exact reverse direction for this toy pair. A trained model estimates velocities from many pairs.</figcaption></figure>

Of course, the model never gets to see the clean answer at inference time. It has to estimate a direction from the current noisy chunk, the time, the images, the robot state, and the instruction. After each step, I ask it again.

Here’s the subtle part. We’re using squared error again. Why don’t we end up back between the LEGO pieces?

The earlier predictor saw the scene and had to give one answer. The velocity predictor also sees a noisy candidate action and a time. A candidate already leaning left can make a leftward demonstration much more likely than a rightward one. The model still learns an average velocity for a given input, but different starting samples can follow different paths through that field. That’s how the same observation can lead to several distinct reaches.

## Inside ABC-DiT

Imagine changing a single word in the instruction from *left* to *right*. The camera images haven’t changed. Neither have the joint positions. Where does the new instruction enter the model?

<figure class="plot"><strong>One prediction inside ABC-DiT</strong><svg width="100%" viewBox="0 0 620 392" role="img" aria-label="One prediction inside ABC-DiT" font-family="system-ui, sans-serif"><line x1="156" y1="77" x2="156" y2="135" stroke="#182e33" stroke-width="2" stroke-dasharray=""/><text x="156" y="137" font-size="17" fill="#182e33" text-anchor="middle">▼</text><line x1="464" y1="77" x2="464" y2="135" stroke="#182e33" stroke-width="2" stroke-dasharray=""/><text x="464" y="137" font-size="17" fill="#182e33" text-anchor="middle">▼</text><rect x="10" y="9" rx="8" width="292" height="68" fill="#00695f" fill-opacity=".08" stroke="#00695f"/><text x="156" y="36" font-size="17" fill="#00695f" text-anchor="middle">Three cameras → DINOv3</text><text x="156" y="60" font-size="15" fill="#182e33" text-anchor="middle">12 tokens per view</text><rect x="318" y="9" rx="8" width="292" height="68" fill="#565a76" fill-opacity=".08" stroke="#565a76"/><text x="464" y="36" font-size="17" fill="#565a76" text-anchor="middle">CLIP text + state + time</text><text x="464" y="60" font-size="15" fill="#182e33" text-anchor="middle">Instruction, joints, noise level</text><text x="146" y="106" font-size="15" fill="#00695f" text-anchor="end">Cross-attention</text><text x="476" y="106" font-size="15" fill="#565a76" text-anchor="start">AdaLN</text><rect x="10" y="142" rx="8" width="600" height="68" fill="#00695f" fill-opacity=".08" stroke="#00695f"/><text x="310" y="169" font-size="17" fill="#00695f" text-anchor="middle">32 transformer blocks</text><text x="310" y="193" font-size="15" fill="#182e33" text-anchor="middle">Self-attention connects the 30 noisy action tokens</text><line x1="310" y1="210" x2="310" y2="245" stroke="#182e33" stroke-width="2" stroke-dasharray=""/><text x="310" y="247" font-size="17" fill="#182e33" text-anchor="middle">▼</text><rect x="90" y="252" rx="8" width="440" height="68" fill="#af451c" fill-opacity=".08" stroke="#af451c"/><text x="310" y="279" font-size="17" fill="#af451c" text-anchor="middle">Predict velocity and update the chunk</text><text x="310" y="303" font-size="15" fill="#182e33" text-anchor="middle">Repeat 10 times, starting from noise</text><text x="310" y="367" font-size="17" fill="#182e33" text-anchor="middle">Execute 15 of 30 actions, then observe again</text></svg><figcaption>One pass updates every future action. Ten such passes produce a single proposal for the robot.</figcaption></figure>

The [ABC team](https://abc.bot/abc.pdf) explored a version where each camera image was compressed into a single vector. Think about what you’d want to preserve for the lock example. Knowing that there’s a key is useful. Knowing where the tip is relative to the keyhole is much more useful.

In the version I ran, DINOv3 encodes three camera views. Twelve learned queries per camera pool the image features into **36 visual tokens**. Through *cross-attention*, each action token can draw on different parts of that visual information. Through *self-attention*, the future actions can exchange information with each other.

The instruction takes a different route. A frozen CLIP text encoder turns it into a 512-dimensional vector. The model combines that information with the 14-dimensional robot state and the current noise level. Adaptive layer normalization, or *AdaLN*, lets that context adjust the scale and shift of activations inside the transformer. Changing *left* to *right* can therefore change how the network processes the same visual scene.

The size split surprised me. The vision encoder has about 86 million parameters. The action transformer has about 1.93 billion, spread across 32 blocks. That made me curious how much I could recover by keeping the pretrained visual features and learning the action side myself.

## First, can I reproduce ABC?

I ported the ABC training setup to the ARM machines on [TACC’s Vista supercomputer](https://tacc.utexas.edu/) at UT Austin, worked through some video decoding and CUDA compatibility issues, and built [scripts](https://github.com/pranav-B21/abc/tree/pranav_dev/scripts/vista) to launch training runs, recover from hangs, and evaluate checkpoints on the same scenes.

Vista has one GPU per node. To keep the original batch of 180, I split each update across two nodes with 90 examples per GPU. I kept ABC’s model, training loop, and evaluator unchanged for the reproduction. I wanted to check two things separately. Would the released checkpoints score the same on our simulator? And could I train a checkpoint that performed like the released one?

I ran the released policies on four tasks using the paper’s two batches of 20 worlds in sequential CPU MuJoCo.

| Task | ABC paper | My evaluation of the released model |
| --- | ---: | ---: |
| Bottles into a bin | 37 / 40 | 34 / 40 |
| Plates into a dish rack | 29 / 40 | 25 / 40 |
| Pouring | 29 / 40 | 34 / 40 |
| Relative placement | 15 / 40 | 19 / 40 |

The differences went both ways. For the second check, I fine-tuned the 200k-step parent checkpoint on 49.1 hours of simulated bottle demonstrations. After 25,000 updates, my model finished **33 of 40** rollouts. That put it one success behind the released model in the same simulator.

I was comfortable moving on to the larger experiments. I was much less comfortable treating a difference of a few successes as meaningful.

One detail in the simulator changed how I ran the experiments. If I launched 20 worlds with seed 100, I got scenes 100 through 119. If I launched another 20 with seed 101, I got 101 through 120. That’s 40 rollouts, but only 21 distinct scenes.

The two seed values in the reproduction were consecutive. I kept that setup to compare with the published numbers, then changed it for my own experiments.

## What counts as success?

I focused on a simulated task called `put_relative`. The robot sees four to six objects and gets an instruction like *put the mug to the left of the apple*. It has to pick the right object, identify the reference object, and set the first one down in the requested region.

For a leftward placement, the mug has to end up 6–30 cm left of the apple and within 8 cm of it along the other axis. It also has to be set down. The simulator stops on success or after 3,540 robot steps.

<figure>
  <video controls autoplay muted loop playsinline width="100%" src="../assets/media/abc_1.2h_vs_12h_seed20260811.mp4" aria-label="Side-by-side MuJoCo rollout on put_relative comparing ABC-DiT fine-tuned on 1.2h vs 12h of demonstrations"></video>
  <figcaption>Side-by-side <code>put_relative</code> rollout (seed 20260811, overhead camera) · Both checkpoints trained for 25k steps at the default 1e-4 learning rate. The 12h policy finishes early on success (50 / 237 frames); the 1.2h policy times out.</figcaption>
</figure>

For multi-stage tasks like box folding, the ABC team reports *mean progress* rather than binary completion. In my placement experiment, progress measures the closest the object ever gets to the target region. That distinction matters. An object can start near the right spot, or pass through it on the way to the wrong one. I used successful placement as my main outcome.

### The 33–33 tie

In my first evaluation, I gave two versions of the same robot policy 100 scenes to solve. One was the pretrained model. The other had spent 25,000 training steps learning from about 12 hours of demonstrations of the exact task I was testing.

They each solved 33.

The fine-tuned model got closer to the target on average, but the success counts were identical. I wanted to know whether the tie would hold up.

I spaced the seeds 20 apart and gave each policy the same scenes. I aimed for 500. Two batches failed during scene generation for every model, leaving 460 for comparison.

On the 360 additional scenes, the pretrained policy solved 108. The fine-tuned policy solved 142. **The entire 34-scene advantage came from the scenes I would have missed if I’d stopped at 100.**

Eleven of the 460 scenes already satisfied the instruction at the start. I kept them in the totals for consistency. Taking those same scenes out of every run changes the two rates from 30.7% and 38.0% to 29.0% and 36.5%. The comparison barely moves.

## What did pretraining buy me?

I varied two things. First, I changed which weights the policy started with. Second, I trained either on 12 hours of relative placement or on an 87-hour mixture of six tasks. I gave each run 25,000 updates, then tested every model on the same 460 relative placement scenes.

<figure class="plot"><strong>Relative placement success by initialization</strong><svg width="100%" viewBox="0 0 620 310" role="img" aria-label="Relative placement success by initialization" font-family="system-ui, sans-serif"><text x="18" y="29" font-size="17" fill="#00695f" text-anchor="start">12 hours · one task</text><text x="320" y="29" font-size="17" fill="#af451c" text-anchor="start">87 hours · six tasks</text><text x="16" y="80" font-size="16" fill="#182e33" text-anchor="start">New weights</text><line x1="146" y1="56" x2="244.57999999999998" y2="56" stroke="#00695f" stroke-width="14" stroke-dasharray=""/><text x="252.57999999999998" y="62" font-size="16" fill="#182e33" text-anchor="start">9.3%</text><line x1="146" y1="78" x2="233.98000000000002" y2="78" stroke="#af451c" stroke-width="14" stroke-dasharray=""/><text x="241.98000000000002" y="84" font-size="16" fill="#182e33" text-anchor="start">8.3%</text><text x="16" y="167" font-size="16" fill="#182e33" text-anchor="start">DINOv3</text><line x1="146" y1="143" x2="312.41999999999996" y2="143" stroke="#00695f" stroke-width="14" stroke-dasharray=""/><text x="320.41999999999996" y="149" font-size="16" fill="#182e33" text-anchor="start">15.7%</text><line x1="146" y1="165" x2="259.41999999999996" y2="165" stroke="#af451c" stroke-width="14" stroke-dasharray=""/><text x="267.41999999999996" y="171" font-size="16" fill="#182e33" text-anchor="start">10.7%</text><text x="16" y="254" font-size="16" fill="#182e33" text-anchor="start">Full ABC-DiT</text><line x1="146" y1="230" x2="548.8" y2="230" stroke="#00695f" stroke-width="14" stroke-dasharray=""/><text x="556.8" y="236" font-size="16" fill="#182e33" text-anchor="start">38.0%</text><line x1="146" y1="252" x2="482.02" y2="252" stroke="#af451c" stroke-width="14" stroke-dasharray=""/><text x="490.02" y="258" font-size="16" fill="#182e33" text-anchor="start">31.7%</text></svg><figcaption>Each pair compares 25,000 updates on one task (top) and six tasks (bottom). All evaluations used the same 460 scenes.</figcaption></figure>

| Starting weights | 12 h · placement | 87 h · six tasks |
| --- | ---: | ---: |
| New vision and action weights | 43 / 460 (9.3%) | 38 / 460 (8.3%) |
| DINOv3 only | 72 / 460 (15.7%) | 49 / 460 (10.7%) |
| Full ABC-DiT | 175 / 460 (38.0%) | 146 / 460 (31.7%) |

There’s a small but important detail about the first row. Even when I randomized the vision and action networks, I kept the same frozen CLIP text encoder and normalization statistics. In the middle row I started with Meta’s DINOv3 weights and initialized the pooling layers and action network from scratch. In the last row I loaded ABC’s full pretrained checkpoint, including its adapted vision encoder.

On the single task, starting with DINOv3 got me from 43 successes to 72. Starting with the full policy got me to 175. That last jump bundles together everything ABC learned about vision, control, and how to connect the two. I can’t assign all 103 additional successes to the action transformer alone.

### Is more robot data always better?

The right-hand column bothered me. I’d given the model roughly seven times as many hours of data and gotten a lower score in every row. The fully pretrained model went from 175 successes to 146, barely above the parent’s 141.

But what did I hold fixed? The number of updates. Mixing in five more tasks changes how often the model sees the one task I’m testing. And I never scored it on the other five. It could have become more useful overall while getting worse at relative placement.

The experiment I’d run next would match the number of *relative placement* examples seen by both models and evaluate all six tasks. That would help separate the effect of sharing training across tasks from the effect of practicing any one task less often.

## How much task data do I need?

I went back to the full pretrained policy and varied the fraction of the placement demonstrations. I kept the same learning rate and took the checkpoint at 25,000 updates each time.

<figure class="plot"><strong>Success by hours of demonstrations</strong><svg width="100%" viewBox="0 0 620 360" role="img" aria-label="Success by hours of demonstrations" font-family="system-ui, sans-serif"><line x1="66" y1="288" x2="572" y2="288" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="294" font-size="15" fill="#565a76" text-anchor="end">0%</text><line x1="66" y1="234.5" x2="572" y2="234.5" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="240.5" font-size="15" fill="#565a76" text-anchor="end">10%</text><line x1="66" y1="181" x2="572" y2="181" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="187" font-size="15" fill="#565a76" text-anchor="end">20%</text><line x1="66" y1="127.5" x2="572" y2="127.5" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="133.5" font-size="15" fill="#565a76" text-anchor="end">30%</text><line x1="66" y1="74" x2="572" y2="74" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="80" font-size="15" fill="#565a76" text-anchor="end">40%</text><text x="115.61" y="315" font-size="17" fill="#182e33" text-anchor="middle">1.21 h</text><text x="189.82" y="315" font-size="17" fill="#182e33" text-anchor="middle">3.02 h</text><text x="314.04999999999995" y="315" font-size="17" fill="#182e33" text-anchor="middle">6.05 h</text><text x="561.69" y="315" font-size="17" fill="#182e33" text-anchor="middle">12.09 h</text><line x1="66" y1="123.75500000000002" x2="572" y2="123.75500000000002" stroke="#182e33" stroke-width="1.7" stroke-dasharray="5 5"/><text x="20" y="349" font-size="16" fill="#182e33" text-anchor="start">Dashed line · pretrained policy, 30.7%</text><g id="hours0"><line x1="115.61" y1="219.51999999999998" x2="115.61" y2="183.675" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="108.61" y1="219.51999999999998" x2="122.61" y2="219.51999999999998" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="108.61" y1="183.675" x2="122.61" y2="183.675" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><text x="115.61" y="173.675" font-size="17" fill="#00695f" text-anchor="middle">15.9%</text><circle cx="115.61" cy="202.935" r="5" fill="#00695f"><title>15.9%</title></circle><line x1="115.61" y1="202.935" x2="189.82" y2="164.95" stroke="#00695f" stroke-width="2.7" stroke-dasharray=""/><line x1="189.82" y1="184.21" x2="189.82" y2="143.01500000000001" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="182.82" y1="184.21" x2="196.82" y2="184.21" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="182.82" y1="143.01500000000001" x2="196.82" y2="143.01500000000001" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><text x="189.82" y="133.01500000000001" font-size="17" fill="#00695f" text-anchor="middle">23.0%</text><circle cx="189.82" cy="164.95" r="5" fill="#00695f"><title>23%</title></circle><line x1="189.82" y1="164.95" x2="314.04999999999995" y2="125.36000000000001" stroke="#00695f" stroke-width="2.7" stroke-dasharray=""/><line x1="314.04999999999995" y1="146.76000000000002" x2="314.04999999999995" y2="101.82000000000002" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="307.04999999999995" y1="146.76000000000002" x2="321.04999999999995" y2="146.76000000000002" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="307.04999999999995" y1="101.82000000000002" x2="321.04999999999995" y2="101.82000000000002" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><text x="314.04999999999995" y="91.82000000000002" font-size="17" fill="#00695f" text-anchor="middle">30.4%</text><circle cx="314.04999999999995" cy="125.36000000000001" r="5" fill="#00695f"><title>30.4%</title></circle><line x1="314.04999999999995" y1="125.36000000000001" x2="561.69" y2="84.70000000000002" stroke="#00695f" stroke-width="2.7" stroke-dasharray=""/><line x1="561.69" y1="107.70499999999998" x2="561.69" y2="60.09" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="554.69" y1="107.70499999999998" x2="568.69" y2="107.70499999999998" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><line x1="554.69" y1="60.09" x2="568.69" y2="60.09" stroke="#00695f" stroke-width="2" stroke-dasharray=""/><text x="561.69" y="50.09" font-size="17" fill="#00695f" text-anchor="middle">38.0%</text><circle cx="561.69" cy="84.70000000000002" r="5" fill="#00695f"><title>38%</title></circle></g></svg><figcaption>Bars show 95% Wilson intervals over scenes for each checkpoint. They do not capture variation between training runs.</figcaption></figure>

| Hours | Solved | Success | 95% interval |
|---|---:|---:|---:|
| 1.21 | 73 | 15.9% | 12.8–19.5% |
| 3.02 | 106 | 23.0% | 19.4–27.1% |
| 6.05 | 140 | 30.4% | 26.4–34.8% |
| 12.09 | 175 | 38.0% | 33.7–42.6% |

Six hours of demonstrations got me almost exactly back to where I started. With just over an hour, the robot lost nearly half its original success rate.

## What happens if we change the way we fine-tune?

Holding the number of updates fixed sounds fair. But with a tenth of the data, the model sees the same examples roughly ten times as often. I’d changed both how much experience the robot had and how often it repeated that experience.

So I went back to the smallest dataset and lowered the learning rate from 0.0001 to 0.00001. I also tried slowing down just the vision encoder.

The batch size was 180. Over 25,000 updates that’s 4.5 million sampled training examples for each run. Those are overlapping chunks drawn from demonstrations, so 4.5 million examples can contain an awful lot of the same reach.

<figure class="plot"><strong>Same 1.21 hours, different learning rates</strong><svg width="100%" viewBox="0 0 620 360" role="img" aria-label="Same 1.21 hours, different learning rates" font-family="system-ui, sans-serif"><line x1="66" y1="288" x2="572" y2="288" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="294" font-size="15" fill="#565a76" text-anchor="end">0%</text><line x1="66" y1="234.5" x2="572" y2="234.5" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="240.5" font-size="15" fill="#565a76" text-anchor="end">10%</text><line x1="66" y1="181" x2="572" y2="181" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="187" font-size="15" fill="#565a76" text-anchor="end">20%</text><line x1="66" y1="127.5" x2="572" y2="127.5" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="133.5" font-size="15" fill="#565a76" text-anchor="end">30%</text><line x1="66" y1="74" x2="572" y2="74" stroke="#d2dcd7" stroke-width="1" stroke-dasharray=""/><text x="55" y="80" font-size="15" fill="#565a76" text-anchor="end">40%</text><text x="66" y="315" font-size="17" fill="#182e33" text-anchor="middle">5k</text><text x="190" y="315" font-size="17" fill="#182e33" text-anchor="middle">10k</text><text x="314" y="315" font-size="17" fill="#182e33" text-anchor="middle">15k</text><text x="438" y="315" font-size="17" fill="#182e33" text-anchor="middle">20k</text><text x="562" y="315" font-size="17" fill="#182e33" text-anchor="middle">25k</text><line x1="66" y1="123.75500000000002" x2="572" y2="123.75500000000002" stroke="#182e33" stroke-width="1.7" stroke-dasharray="5 5"/><text x="20" y="349" font-size="16" fill="#182e33" text-anchor="start">Dashed line · pretrained policy, 30.7%</text><text x="12" y="26" font-size="17" fill="#af451c" text-anchor="start">Original</text><text x="170" y="26" font-size="17" fill="#565a76" text-anchor="start">Lower for vision</text><text x="415" y="26" font-size="17" fill="#00695f" text-anchor="start">Lower for all</text><g id="rates0"><circle cx="66" cy="170.3" r="5" fill="#af451c"><title>22%</title></circle><line x1="66" y1="170.3" x2="190" y2="172.97500000000002" stroke="#af451c" stroke-width="2.7" stroke-dasharray=""/><circle cx="190" cy="172.97500000000002" r="5" fill="#af451c"><title>21.5%</title></circle><line x1="190" y1="172.97500000000002" x2="314" y2="200.79500000000002" stroke="#af451c" stroke-width="2.7" stroke-dasharray=""/><circle cx="314" cy="200.79500000000002" r="5" fill="#af451c"><title>16.3%</title></circle><line x1="314" y1="200.79500000000002" x2="438" y2="202.935" stroke="#af451c" stroke-width="2.7" stroke-dasharray=""/><circle cx="438" cy="202.935" r="5" fill="#af451c"><title>15.9%</title></circle><line x1="438" y1="202.935" x2="562" y2="202.935" stroke="#af451c" stroke-width="2.7" stroke-dasharray=""/><circle cx="562" cy="202.935" r="5" fill="#af451c"><title>15.9%</title></circle></g><g id="rates1"><circle cx="66" cy="164.95" r="5" fill="#565a76"><title>23%</title></circle><line x1="66" y1="164.95" x2="190" y2="191.7" stroke="#565a76" stroke-width="2.7" stroke-dasharray=""/><circle cx="190" cy="191.7" r="5" fill="#565a76"><title>18%</title></circle><line x1="190" y1="191.7" x2="314" y2="200.79500000000002" stroke="#565a76" stroke-width="2.7" stroke-dasharray=""/><circle cx="314" cy="200.79500000000002" r="5" fill="#565a76"><title>16.3%</title></circle><line x1="314" y1="200.79500000000002" x2="438" y2="214.705" stroke="#565a76" stroke-width="2.7" stroke-dasharray=""/><circle cx="438" cy="214.705" r="5" fill="#565a76"><title>13.7%</title></circle><line x1="438" y1="214.705" x2="562" y2="195.98000000000002" stroke="#565a76" stroke-width="2.7" stroke-dasharray=""/><circle cx="562" cy="195.98000000000002" r="5" fill="#565a76"><title>17.2%</title></circle></g><g id="rates2"><circle cx="66" cy="114.66000000000003" r="5" fill="#00695f"><title>32.4%</title></circle><line x1="66" y1="114.66000000000003" x2="190" y2="156.39000000000001" stroke="#00695f" stroke-width="2.7" stroke-dasharray=""/><circle cx="190" cy="156.39000000000001" r="5" fill="#00695f"><title>24.6%</title></circle><line x1="190" y1="156.39000000000001" x2="314" y2="153.18" stroke="#00695f" stroke-width="2.7" stroke-dasharray=""/><circle cx="314" cy="153.18" r="5" fill="#00695f"><title>25.2%</title></circle><line x1="314" y1="153.18" x2="438" y2="159.065" stroke="#00695f" stroke-width="2.7" stroke-dasharray=""/><circle cx="438" cy="159.065" r="5" fill="#00695f"><title>24.1%</title></circle><line x1="438" y1="159.065" x2="562" y2="160.13500000000002" stroke="#00695f" stroke-width="2.7" stroke-dasharray=""/><circle cx="562" cy="160.13500000000002" r="5" fill="#00695f"><title>23.9%</title></circle></g></svg><div class="tools" hidden id="toggle"><button type="button" aria-pressed="true">Original</button><button type="button" aria-pressed="true">Vision only</button><button type="button" aria-pressed="true">All weights</button></div><figcaption>Success at five checkpoints. Lowering the learning rate everywhere gave the highest observed score at 5k.</figcaption></figure>

| Learning rate | 5k steps | 10k | 15k | 20k | 25k |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original, 0.0001 | 22.0% | 21.5% | 16.3% | 15.9% | 15.9% |
| Lower for vision only | 23.0% | 18.0% | 16.3% | 13.7% | 17.2% |
| Lower everywhere, 0.00001 | **32.4%** | 24.6% | 25.2% | 24.1% | 23.9% |

The most interesting comparison to me is between 5,000 and 25,000 steps in the last row. I could take the same model, give it the same demonstrations for another 20,000 updates, and lose 8.5 percentage points of success.

It’s tempting to call 32.4% a win over the original 30.7%. I wouldn’t. I picked the best of five checkpoints after seeing the test results, and I only trained each recipe once. Testing hundreds of scenes tells me more about those particular checkpoints. It doesn’t tell me how reliably I can train another one just as good.

### What did the losses look like?

For the original recipe, I also logged how well the policy fit the examples it saw during training and how it did on held-out demonstrations. The figure below compares the two. I’ve plotted the endpoints I recorded, so the lines connecting them don’t tell us what happened in between.

<figure class="plot"><strong>Training and validation loss</strong><svg width="100%" viewBox="0 0 620 250" role="img" aria-label="Training loss falls while validation loss rises on the 1.21 hour run" id="lossChart" font-family="system-ui, sans-serif"><text x="45" y="30" font-size="17" fill="#00695f">Training · first log to 25k</text><text x="335" y="30" font-size="17" fill="#af451c">Validation · 5k to 25k</text><path d="M65 215H560" stroke="#d2dcd7"/><text x="5" y="220" fill="#565a76" font-size="15">0.00</text><path d="M65 175H560" stroke="#d2dcd7"/><text x="5" y="180" fill="#565a76" font-size="15">0.05</text><path d="M65 135H560" stroke="#d2dcd7"/><text x="5" y="140" fill="#565a76" font-size="15">0.10</text><path d="M65 95H560" stroke="#d2dcd7"/><text x="5" y="100" fill="#565a76" font-size="15">0.15</text><path d="M65 55H560" stroke="#d2dcd7"/><text x="5" y="60" fill="#565a76" font-size="15">0.20</text><line id="trend0" x1="163" x2="480" y1="136.44" y2="207.96" stroke="#00695f" stroke-width="4"/><text id="first0" x="155" text-anchor="end" y="141.44" font-size="15">0.0982</text><text id="last0" x="488" y="212.96" font-size="15">0.0088</text><line id="trend1" x1="163" x2="480" y1="110.76" y2="70.44" stroke="#af451c" stroke-width="4"/><text id="first1" x="155" text-anchor="end" y="115.76" font-size="15">0.1303</text><text id="last1" x="488" y="75.44" font-size="15">0.1807</text><text x="310" y="242" text-anchor="middle" id="lossLabel" font-size="16">1.21 hours · single task</text></svg><div class="tools" id="lossselect" hidden><button type="button" aria-pressed="true">1.21 h</button><button type="button" aria-pressed="false">3.02 h</button><button type="button" aria-pressed="false">6.05 h</button><button type="button" aria-pressed="false">12.09 h</button><button type="button" aria-pressed="false">87 h</button></div><figcaption>First and last logged training losses use a different starting point from the validation series. The 87-hour run mixes six tasks.</figcaption></figure>

Training loss fell in every run. Validation loss rose in all four single-task runs, even the 12-hour one that beat the pretrained policy. The six-task run was the only one where validation loss fell, from 0.0836 to 0.0757. That run had its own validation mix, so I wouldn’t rank policies by comparing the raw losses across datasets.

## When validation loss and the robot disagree

There’s another plausible explanation for the original gap between DINOv3 and the full policy. Maybe 25,000 updates is a reasonable budget for adapting a trained policy and a terrible budget for learning to control two arms from scratch.

So I let a **separate DINOv3-initialized run** train for 75,000 steps on the 12-hour dataset. Its own 25k checkpoint scored 13.3%, compared with 15.7% for the earlier run. That difference is a useful reminder that I can get different answers even before changing the recipe.

<figure class="plot"><strong>Three ways to score the longer run</strong><svg width="100%" viewBox="0 0 620 270" role="img" aria-label="Three ways to score the longer run" font-family="system-ui, sans-serif"><text x="10" y="40" font-size="16" fill="#182e33" text-anchor="start">Task success</text><text x="248" y="40" font-size="17" fill="#00695f" text-anchor="middle">13.3%</text><text x="248" y="64" font-size="15" fill="#565a76" text-anchor="middle">25k</text><line x1="287" y1="35" x2="356" y2="35" stroke="#d2dcd7" stroke-width="2" stroke-dasharray="4 4"/><text x="395" y="40" font-size="17" fill="#00695f" text-anchor="middle">17.0%</text><text x="395" y="64" font-size="15" fill="#565a76" text-anchor="middle">50k</text><line x1="434" y1="35" x2="506" y2="35" stroke="#d2dcd7" stroke-width="2" stroke-dasharray="4 4"/><text x="545" y="40" font-size="17" fill="#00695f" text-anchor="middle">23.0%</text><text x="545" y="64" font-size="15" fill="#565a76" text-anchor="middle">75k</text><text x="10" y="127" font-size="16" fill="#182e33" text-anchor="start">Validation loss</text><text x="277" y="127" font-size="17" fill="#af451c" text-anchor="middle">0.0820</text><text x="277" y="151" font-size="15" fill="#565a76" text-anchor="middle">30k</text><line x1="316" y1="122" x2="506" y2="122" stroke="#d2dcd7" stroke-width="2" stroke-dasharray="4 4"/><text x="545" y="127" font-size="17" fill="#af451c" text-anchor="middle">0.1112</text><text x="545" y="151" font-size="15" fill="#565a76" text-anchor="middle">75k</text><text x="10" y="214" font-size="16" fill="#182e33" text-anchor="start">Reconstruction error</text><text x="248" y="214" font-size="17" fill="#00695f" text-anchor="middle">0.1054</text><text x="248" y="238" font-size="15" fill="#565a76" text-anchor="middle">25k</text><line x1="287" y1="209" x2="411" y2="209" stroke="#d2dcd7" stroke-width="2" stroke-dasharray="4 4"/><text x="450" y="214" font-size="17" fill="#00695f" text-anchor="middle">0.0895</text><text x="450" y="238" font-size="15" fill="#565a76" text-anchor="middle">60k</text><line x1="489" y1="209" x2="506" y2="209" stroke="#d2dcd7" stroke-width="2" stroke-dasharray="4 4"/><text x="545" y="214" font-size="17" fill="#00695f" text-anchor="middle">0.0912</text><text x="545" y="238" font-size="15" fill="#565a76" text-anchor="middle">75k</text></svg><figcaption>Selected recorded values. Each row shows its own training steps. Lower is better for both errors, higher for success.</figcaption></figure>

I would’ve been tempted to stop around 30k. The flow-matching loss on held-out examples reached its minimum there, then climbed about 36% by 75k. Meanwhile, the error in reconstructing the demonstrated actions kept improving until about 60k. And the robot solved a greater fraction of scenes at each of the three checkpoints I actually evaluated.

There’s no contradiction in those measurements. The first asks how accurately the network predicts velocities at sampled noise levels. The second asks how close its reconstructed actions are to the recording. The third lets the robot act, see what happened, and correct itself. If the demonstrator picked up the mug by the handle and the robot picked it up by the rim, the simulator might be perfectly happy with both.

I didn’t evaluate task success at exactly 30k, so I can’t say how many scenes an early stop there would have cost. I can say I was too quick to dismiss longer training. By 75k the model was still behind the untouched parent, but the gap had narrowed considerably.

## So, would I fine-tune on an hour of data?

I’d keep the pretrained checkpoint around and give it a fair shot in the evaluation. I’d also try a smaller learning rate and start saving checkpoints much earlier. With this little data, the most useful checkpoint I saw was the first one I measured.

I don’t think the experiment establishes a six-hour minimum for fine-tuning. Six hours is roughly where *one particular training recipe* caught up with the original policy on *one task*. Changing the recipe moved that comparison considerably.

For the next round I picked a rule in advance. Choose the checkpoint with the lowest loss on held-out demonstrations, then measure how often it completes the task. I’m curious how much I can trust that rule. I’d like to see how often the checkpoint that wins on held-out demonstrations also wins when I let the robot act.

## Conclusions

So where does that leave us? Let’s revisit the question from the start of the post, now with everything these experiments showed:

- **Start from a full pretrained policy whenever you can.** Pretrained vision features alone help—DINOv3 raised single-task success from 9.3% to 15.7%—but the real jump came from inheriting the full ABC-DiT weights, reaching 38.0% on the same 12 hours of data. What you’re buying isn’t just better image features; it’s the coupling between vision, action chunking, and flow-matching dynamics.
- **Treat small-data fine-tuning as a recipe problem, not just a data problem.** Running the default learning rate for 25,000 updates on 1.21 hours of demonstrations cut success nearly in half, from 30.7% down to 15.9%. Dropping the learning rate by 10× and checking earlier checkpoints recovered—and slightly passed—the pretrained baseline at 5k steps, before extra updates eroded it again.
- **Don’t trust validation loss or small rollouts on their own.** Stopping at 100 scenes hid a 34-scene advantage, and flow-matching validation loss climbed even while closed-loop task success kept improving from 13.3% to 23.0%. In robot learning, offline loss and live rollout behavior measure different things.

If you follow this playbook, you should expect a policy that adapts far better than training from scratch and makes much better use of a few hours of demonstrations. What you shouldn’t expect is a policy that blindly improves with more updates, transfers cleanly from an hour of data under default hyperparameters, or escapes the cost of collecting teleoperated trajectories in the first place.

That last limitation is, to me, the most exciting part. Every hour on the curves above still required someone holding the controls. Ordinary human video is vastly cheaper to collect, and work like [Learning to Act without Actions](https://arxiv.org/abs/2312.10812), [Latent Action Pretraining from Videos](https://arxiv.org/abs/2410.11758), [EgoMimic](https://arxiv.org/abs/2410.24221), and [DreamDojo](https://arxiv.org/abs/2602.06949) points to open questions that are still wide open:

- **Can unlabeled human video shift the data curve to the left?** If I add a stage of video pretraining—and test it against shuffled frames—does the policy actually learn motion and manipulation beyond seeing more static images?
- **How do we separate camera motion from real action in latent action models?** Compressing transitions between frames into a compact code can capture *move the object*, or it can just as easily capture *tilt the camera*.
- **How should we pick checkpoints and weight multi-task mixtures without burning hundreds of rollouts?** Knowing when offline metrics actually predict closed-loop success—and how to share training across tasks without diluting any single one—remains surprisingly messy.


There’s much I didn’t get to cover in this post, and I encourage you to read the papers and code linked below for more details.

Please let me know if you find any errors or have any questions! Thanks for reading! :)

---

*Both rollout clips are excerpted from autonomous real-world demonstrations by the [ABC team](https://abc.bot/). My experiments were in simulation. The reach and flow illustrations use toy examples. The experimental figures use recorded checkpoints.*

[ABC paper](https://abc.bot/abc.pdf) · [My code](https://github.com/pranav-B21/abc/tree/pranav_dev) · [Vista scripts](https://github.com/pranav-B21/abc/tree/pranav_dev/scripts/vista) · [Run log and paired comparisons](https://github.com/pranav-B21/abc/blob/pranav_dev/agent_logbook/RUNS.md)

<script>
(()=>{
const lossRows=[[.0982,.0088,.1303,.1807],[.0943,.0193,.1052,.1360],[.0966,.0235,.0878,.1186],[.0915,.0232,.0815,.0982],[.0908,.0459,.0836,.0757]];
const el=id=>document.getElementById(id),buttons=id=>Array.from(el(id).querySelectorAll("button"));
document.querySelectorAll(".plot .tools").forEach(t=>t.hidden=false);
buttons("routes").forEach((b,i)=>b.onclick=()=>{
buttons("routes").forEach(v=>v.setAttribute("aria-pressed",String(v===b)));
let hand=el("hand"),x=[125,310,495][i];hand.setAttribute("cx",x);
if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&hand.animate)hand.animate([{transform:"translate("+(310-x)+"px,163px)"},{transform:"translate(0,0)"}],{duration:620})});
buttons("lossselect").forEach((b,i)=>b.onclick=()=>{
buttons("lossselect").forEach(v=>v.setAttribute("aria-pressed",String(v===b)));
let title=b.textContent+(i===4?" · six tasks":" · single task");
el("lossLabel").textContent=title;el("lossChart").setAttribute("aria-label",title+" training and validation endpoints "+lossRows[i].join(", "));
for(let j=0;j<2;j++)for(let k=0;k<2;k++){
let v=lossRows[i][2*j+k],y=215-800*v,label=el((k?"last":"first")+j);
el("trend"+j).setAttribute("y"+(k+1),y);label.setAttribute("y",y+5+(!k&&i>1?(j?14:-14):0));label.textContent=v.toFixed(4)}
});
let s=el("step"),timer;
function refresh(){let k=Number(s.value),msg="t = "+(1-k/10).toFixed(1)+"   ·   x = "+(-1+0.3*k).toFixed(1);el("point").setAttribute("cx",70+k*48);el("readout").textContent=msg;s.setAttribute("aria-valuetext",msg)}
s.oninput=()=>{clearInterval(timer);refresh()};
el("play").onclick=()=>{clearInterval(timer);s.value=0;refresh();timer=setInterval(()=>{s.value=Number(s.value)+1;refresh();if(+s.value>=10)clearInterval(timer)},280)};
buttons("toggle").forEach((b,i)=>b.onclick=()=>{let show=b.getAttribute("aria-pressed")!=="true";b.setAttribute("aria-pressed",String(show));el("rates"+i).style.visibility=show?"visible":"hidden"});
})();
</script>
