namespace Segres.Domain.Entities;

public sealed class Maquina
{
    public int MaquinaId { get; set; }
    public int? SedeId { get; set; }
    public Sede? Sede { get; set; }
    public string Codigo { get; set; } = "";
    public string Nombre { get; set; } = "";
    public string? Serie { get; set; }
    public string? Modelo { get; set; }
    public string? Fabricante { get; set; }
    public DateOnly? FechaPuestaServicio { get; set; }
    public long? ContadorActual { get; set; }
    public decimal? ProduccionPorHora { get; set; }
    public string? UnidadContador { get; set; }
    public bool Critica { get; set; }
    public bool Activa { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
