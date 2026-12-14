type Page<T> = { data: T[] | null; error: { message: string } | null }

export async function readAllPages<T extends { id: string }>(
  read: (from: number, to: number) => PromiseLike<Page<T>>,
  size = 500,
): Promise<T[]> {
  const unique = new Map<string, T>()
  for (let offset = 0; ; offset += size) {
    const { data, error } = await read(offset, offset + size - 1)
    if (error) throw Error(error.message)
    for (const item of data ?? []) unique.set(item.id, item)
    if ((data?.length ?? 0) < size) return [...unique.values()]
  }
}
