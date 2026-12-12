export const workExamples = {
  release: {
    lang: 'typescript',
    code: `import { defineConfig, presets, z } from "rlse.ts";

export default defineConfig({
  args: z.object({
    level: z
      .enum(["patch", "minor", "major", "preup"])
      .default("patch")
      .describe("Release level"),
  }),
  flow: ({ args }) =>
    presets.npmRelease({
      resolvePackage: { name: "vanilla-ts" },
      calculateNextSemver: { level: args.level },
      runCommand: "pnpm build",
      publishNpmPackage: { dryRun: true },
      commit: false,
      push: false,
    }),
});`,
  },
  component: {
    lang: 'tsx',
    code: `export const TestA = ({ text }: { text: string }) => {
  return (
    <>
      <div>TestA</div>
      <p>{text}</p>
    </>
  )
}`,
  },
  story: {
    lang: 'typescript',
    code: `import type { Meta, StoryObj } from '@storybook/react'

import { TestA } from './TestA'

const meta: Meta<typeof TestA> = {
  title: 'components/TestA',
  component: TestA,
  tags: ['autodocs'],
  args: { text: undefined },
  argTypes: { text: { control: 'text' } },
}

export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = {}`,
  },
} as const;
