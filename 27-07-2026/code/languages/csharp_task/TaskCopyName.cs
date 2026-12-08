// ===========================================================================
//  ЗАДАНИЕ 2.4в. C# (.NET): найти дефект, исправить, запустить.
//
//  Запуск из каталога code (нужен .NET SDK 10):
//      dotnet run --project languages/csharp_task/TaskCopyName.csproj
//  Без установки: онлайн-компилятор с поддержкой C#. Вставьте этот файл
//  целиком, проект для этого не нужен.
//
//  Программа копирует пять имён в буфер фиксированной ёмкости.
//  Ёмкость буфера – 16 элементов char (кодовых единиц UTF-16 по 2 байта).
//  Все имена записаны в ASCII: один символ – один элемент char.
//
//  Условие, критерий приёмки и разбор – в практикуме, шаг 2.4в.
// ===========================================================================

using System;

static class TaskCopyName
{
    const int BufSize = 16;   // ёмкость буфера в элементах char

    // Скопировать имя в буфер и вернуть скопированную часть.
    static string CopyName(string source)
    {
        char[] buffer = new char[BufSize];
        int count = source.Length;
        for (int i = 0; i < count; i++)
        {
            buffer[i] = source[i];
        }
        return new string(buffer, 0, count);
    }

    static void Main()
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        Console.WriteLine($"Ёмкость буфера: {BufSize} элементов char");
        Console.WriteLine();

        string[] names =
        {
            "Petrov S. I.",
            "Kuznetsov D. A.",
            "Kuznetsova D. A.",
            "Aleksandrov A. P.",
            "Ivanova Anna Petrovna, security officer",
        };

        foreach (string name in names)
        {
            string copy = CopyName(name);
            Console.WriteLine($"{name.Length,2} симв.: [{name}] -> [{copy}]");
        }
    }
}
