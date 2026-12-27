import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.{mjs,ts}'],
    // 時間の上限は、固まった時に止めるためだけの物。迷宮をたくさん作るテストは、ほかの段と同時に走ると何倍も遅くなるので、既定の5秒では足りない
    testTimeout: 60000,
  },
});
