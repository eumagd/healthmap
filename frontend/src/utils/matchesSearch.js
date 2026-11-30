function matchesSearch(query, ...values) {
  const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR')

  return (
    !normalizedQuery ||
    values.some((value) =>
      value.toLocaleLowerCase('pt-BR').includes(normalizedQuery),
    )
  )
}

export default matchesSearch
